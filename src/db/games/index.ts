import "server-only";

import { drizzle } from "drizzle-orm/better-sqlite3";
import path from "path";
import fs from "fs";
import * as schema from "./schema";
import { closeDatabase, openDatabase } from "@/db/open-database";
import { gamesDir } from "@/lib/config";

export type Db = ReturnType<typeof drizzle<typeof schema>>;

/**
 * This bundle's Drizzle wrapper per game. The connection under each is the
 * process-wide one from `openDatabase`, shared with the other bundle; a
 * wrapper is reused only while that connection is open.
 */
const dbInstances: Map<string, Db> = new Map();

function gameDbFile(gameId: string): string {
  return path.join(gamesDir(), `${gameId}.db`);
}

export async function createDb(gameId: string): Promise<Db> {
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

  const dbInstance = drizzle(openDatabase(gameDbFile(gameId)), { schema });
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
  closeDatabase(gameDbFile(gameId));
}

export async function getDb(gameId: string): Promise<Db | null> {
  const cached = dbInstances.get(gameId);
  if (cached?.$client.open) return cached;

  /* v8 ignore start -- server-only guard; window is always undefined under the node test env */
  if (typeof window !== "undefined") {
    throw new Error("SQLite can only be used on the server");
  }
  /* v8 ignore stop */

  const dbFile = gameDbFile(gameId);
  if (!fs.existsSync(/*turbopackIgnore: true*/ dbFile)) {
    dbInstances.delete(gameId);
    return null;
  }
  const dbInstance = drizzle(openDatabase(dbFile), { schema });
  dbInstances.set(gameId, dbInstance);

  return dbInstance;
}
