import "server-only";
import path from "path";
import Database from "better-sqlite3";
import { logger } from "@/lib/log";

/**
 * Shared SQLite "open a database" helper.
 *
 * Every database in the app — the game-index, the per-game databases (created
 * dynamically at runtime), players and system/settings — MUST be opened through
 * this helper so they all inherit the same durability settings and are tracked
 * centrally for graceful shutdown.
 *
 * Durability rationale (see docs/durability-and-operations.md):
 * the appliance can lose power mid-write. WAL mode plus `synchronous = NORMAL`
 * greatly reduces the corruption risk from power loss and improves concurrent
 * read/write behaviour, while `busy_timeout` avoids spurious "database is
 * locked" errors under concurrent access.
 */

/**
 * Every open connection, keyed by its absolute file path: one connection per
 * database file for the whole process.
 *
 * Stored on `globalThis`, NOT a module-level `const`. The app runs as two
 * separate bundles (the custom server, which owns Socket.IO and the timers,
 * and the Next.js route handlers), each with its own copy of this module. A
 * module-local registry would give each bundle its own connections to the same
 * file, so closing a game's database for Delete Game in a route would leave the
 * socket server's connection open on the deleted file, and graceful shutdown
 * (run by the server) would never checkpoint the routes' connections. (Same
 * rationale as the Socket.IO server in `@/socket/websocket`.)
 *
 * Only the raw better-sqlite3 connection is shared. Each bundle wraps it in
 * its own Drizzle instance, because the bundles hold separate copies of
 * Drizzle and the schemas; Drizzle only calls the connection's `prepare` and
 * friends, so a connection opened by one bundle serves the other.
 */
const CONNECTIONS_KEY = "__bridgeBoxDatabases" as const;
type ConnectionsGlobal = typeof globalThis & {
  [CONNECTIONS_KEY]?: Map<string, Database.Database>;
};
function openConnections(): Map<string, Database.Database> {
  const g = globalThis as ConnectionsGlobal;
  return (g[CONNECTIONS_KEY] ??= new Map<string, Database.Database>());
}

/**
 * The process's connection to a SQLite database file: the open one when there
 * is one, otherwise a new connection with the app's standard resilient PRAGMAs,
 * registered for shutdown handling.
 *
 * - `journal_mode = WAL`      — write-ahead logging, resilient to power loss
 * - `synchronous = NORMAL`    — safe with WAL, far fewer fsyncs than FULL
 * - `busy_timeout = 5000`     — wait up to 5s for a lock instead of erroring
 */
export function openDatabase(dbFile: string): Database.Database {
  const file = path.resolve(dbFile);
  const connections = openConnections();
  const existing = connections.get(file);
  if (existing?.open) return existing;
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("synchronous = NORMAL");
  sqlite.pragma("busy_timeout = 5000");
  connections.set(file, sqlite);
  // Keep the registry tidy if a caller closes a connection directly.
  const originalClose = sqlite.close.bind(sqlite);
  sqlite.close = () => {
    if (connections.get(file) === sqlite) connections.delete(file);
    return originalClose();
  };
  return sqlite;
}

/**
 * Checkpoint and close the process's connection to one database file, if it
 * has one, so the files can be removed (Delete Game). Every bundle's cached
 * Drizzle wrapper sees the connection is closed and opens a fresh one if the
 * file is still there. Best-effort: an already-closed or unreadable file is
 * left as it is.
 */
export function closeDatabase(dbFile: string): void {
  const sqlite = openConnections().get(path.resolve(dbFile));
  if (!sqlite) return;
  try {
    sqlite.pragma("wal_checkpoint(TRUNCATE)");
  } catch (err) {
    logger.error({ err }, "WAL checkpoint failed while closing a database");
  }
  try {
    sqlite.close();
  } catch (err) {
    logger.error({ err }, "Failed to close a database");
  }
  openConnections().delete(path.resolve(dbFile));
}

/**
 * Checkpoint the WAL and close every open database connection.
 *
 * Called from the process signal handlers (SIGINT/SIGTERM) so that a
 * `pm2 reload`, reboot or power-down leaves no dangling `-wal`/`-shm` files and
 * no half-written transactions. Best-effort and idempotent: individual failures
 * are logged but never prevent the remaining connections from closing.
 */
export function closeAllDatabases(): void {
  const connections = openConnections();
  for (const [file, sqlite] of [...connections]) {
    try {
      // TRUNCATE folds the WAL back into the main db file and resets it, so the
      // on-disk .db is fully up to date and the -wal file does not keep growing.
      sqlite.pragma("wal_checkpoint(TRUNCATE)");
    } catch (err) {
      logger.error({ err }, "WAL checkpoint failed during shutdown");
    }

    try {
      sqlite.close();
    } catch (err) {
      logger.error({ err }, "Failed to close a database during shutdown");
    }

    connections.delete(file);
  }
}

/** Number of currently-open connections (exposed for tests/diagnostics). */
export function openConnectionCount(): number {
  return openConnections().size;
}
