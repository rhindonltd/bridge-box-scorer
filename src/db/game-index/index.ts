import { drizzle } from "drizzle-orm/better-sqlite3";
import path from "path";
import fs from "fs";
import * as schema from "./schema";
import { openDatabase } from "@/db/open-database";

import { dataDir } from "@/lib/config";

let dbInstance: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb() {
  // Reuse this bundle's wrapper only while the shared connection is open.
  if (dbInstance?.$client.open) return dbInstance;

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
