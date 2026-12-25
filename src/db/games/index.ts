import "server-only";

import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "path";
import fs from "fs";
import * as schema from "./schema";
import { closeDatabase, openDatabase } from "@/db/open-database";
import { resolveMigrationsFolder } from "@/db/resolve-migrations-folder";
import { gamesDir } from "@/lib/config";
import { isSafeGameId } from "@/model/game-id";

export type Db = ReturnType<typeof drizzle<typeof schema>>;

/**
 * This bundle's Drizzle wrapper per game. The connection under each is the
 * process-wide one from `openDatabase`, shared with the other bundle; a
 * wrapper is reused only while that connection is open.
 */
const dbInstances: Map<string, Db> = new Map();

/**
 * The path of a game's database file, or null when the id is not a safe file
 * name (see `isSafeGameId`): ids arrive from requests, so one must never
 * point outside the games folder.
 */
export function gameDbFile(gameId: string): string | null {
  if (!isSafeGameId(gameId)) return null;
  return path.join(gamesDir(), `${gameId}.db`);
}

export async function createDb(gameId: string): Promise<Db> {
  const dbFile = gameDbFile(gameId);
  if (!dbFile)
    throw new Error(`Not a valid game id: ${JSON.stringify(gameId)}`);
  /* v8 ignore start -- server-only guard; window is always undefined under the node test env */
  if (typeof window !== "undefined") {
    throw new Error("SQLite can only be used on the server");
  }
  /* v8 ignore stop */

  const dir = gamesDir();

  // better-sqlite3 creates the .db file if missing, but only when the parent
  // directory already exists. The per-game "games" dir is a nested path
  // (e.g. /home/bridgebox/data/games) that may not be provisioned on a fresh
  // appliance, so create it — matching every other DB module.
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir))
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });

  const dbInstance = drizzle(openDatabase(dbFile), { schema });
  dbInstances.set(gameId, dbInstance);
  return dbInstance;
}

/**
 * Resolve a game's database, throwing the standard error when it doesn't exist.
 * Every action/query that needs a game db uses this so the null-guard lives in
 * one place instead of being repeated at each call site.
 */
export async function requireGameDb(gameId: string): Promise<Db> {
  const db = await getDb(gameId);
  if (!db) {
    throw new Error("Game db does not exist");
  }
  return db;
}

/**
 * Close the process's connection to a game's database, so the files can be
 * removed (Delete Game). The WAL is folded back first so SQLite has nothing
 * left to write. Both bundles share the connection, so neither keeps the
 * deleted file open. Best-effort: a failure here must not stop the deletion.
 */
export function closeDb(gameId: string): void {
  dbInstances.delete(gameId);
  const dbFile = gameDbFile(gameId);
  if (dbFile) closeDatabase(dbFile);
}

export async function getDb(gameId: string): Promise<Db | null> {
  const cached = dbInstances.get(gameId);
  if (cached?.$client.open) return cached;

  /* v8 ignore start -- server-only guard; window is always undefined under the node test env */
  if (typeof window !== "undefined") {
    throw new Error("SQLite can only be used on the server");
  }
  /* v8 ignore stop */

  // An id that isn't a safe file name names no game.
  const dbFile = gameDbFile(gameId);
  if (!dbFile || !fs.existsSync(/*turbopackIgnore: true*/ dbFile)) {
    dbInstances.delete(gameId);
    return null;
  }
  const dbInstance = drizzle(openDatabase(dbFile), { schema });
  // A game created by an earlier release may predate migrations added since.
  // Bring it up to date before anything queries it. Migrations that have
  // already run are skipped, so this costs one small read per opened game.
  // On failure the wrapper is not cached, so the next call tries again.
  migrate(dbInstance, { migrationsFolder: resolveMigrationsFolder("games") });
  dbInstances.set(gameId, dbInstance);

  return dbInstance;
}
