import "server-only";
import type Database from "better-sqlite3";
import type { Db } from "@/db/games";
import { getDb as getGameIndexDb } from "@/db/game-index";

/**
 * A number for each connection object this bundle has seen, never reused. A
 * closed and reopened database is a new connection, so it gets a new number
 * even though its change counter starts again from zero.
 */
const connectionIds = new WeakMap<Database.Database, number>();
let lastConnectionId = 0;

/** The two probes for one connection, prepared once. */
const probes = new WeakMap<
  Database.Database,
  { changes: Database.Statement; version: Database.Statement }
>();

function probe(conn: Database.Database): string {
  let id = connectionIds.get(conn);
  if (id === undefined) {
    id = ++lastConnectionId;
    connectionIds.set(conn, id);
  }
  let p = probes.get(conn);
  if (!p) {
    p = {
      changes: conn.prepare("SELECT total_changes()").pluck(),
      version: conn.prepare("PRAGMA data_version").pluck(),
    };
    probes.set(conn, p);
  }
  return `${id}.${p.changes.get()}.${p.version.get()}`;
}

/**
 * A value that changes whenever the data a game's results are scored from may
 * have changed: the game's own database and the game index (which holds the
 * scoring type and the combined-ranking setting).
 *
 * For each of the two databases it combines:
 * - which connection it is (a reopened database is a different one);
 * - `total_changes()`: every row this connection has inserted, updated or
 *   deleted, from whichever app bundle, route or socket handler, including
 *   trigger and cascade changes and work later rolled back;
 * - `PRAGMA data_version`: moves when ANOTHER connection commits a change to the
 *   file (the app opens one connection per file, but this is what catches a
 *   write from outside it).
 *
 * It detects writes by reading the databases themselves, so it does not depend
 * on anyone remembering to announce a change. It can move when nothing that
 * matters changed (a rolled-back write, a write to an unrelated table); that
 * only costs a recomputation.
 *
 * Returns null when it cannot vouch for the data: while either connection is
 * inside a transaction, whose writes may yet be rolled back (the counter never
 * goes down, so a value read then could later match rolled-back data). A null
 * means "do not cache".
 *
 * The evidence for each of these properties is in
 * `src/db/total-changes-spike.int.test.ts` and `data-revision.int.test.ts`.
 */
export function gameDataRevision(gameDb: Db): string | null {
  const game = gameDb.$client;
  const index = getGameIndexDb().$client;
  if (game.inTransaction || index.inTransaction) return null;
  return `g${probe(game)}|i${probe(index)}`;
}
