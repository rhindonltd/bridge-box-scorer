import { drizzle } from "drizzle-orm/better-sqlite3";
import path from "path";
import fs from "fs";
import * as schema from "./schema";
import { openDatabase } from "@/db/open-database";

import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { dataDir } from "@/lib/config";

let dbInstance: BetterSQLite3Database<typeof schema> | null = null;

export function getDb() {
  if (dbInstance) return dbInstance;

  /* v8 ignore start -- server-only guard; window is always undefined under the node test env */
  if (typeof window !== "undefined") {
    throw new Error("SQLite can only run on the server");
  }
  /* v8 ignore stop */

  const dir = dataDir();
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir))
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });

  const dbFile = path.join(dir, "game-index.db");
  const sqlite = openDatabase(dbFile);

  dbInstance = drizzle(sqlite, { schema });

  return dbInstance;
}
