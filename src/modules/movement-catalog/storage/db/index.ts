import "server-only";

import { drizzle } from "drizzle-orm/better-sqlite3";
import path from "path";
import fs from "fs";
import * as schema from "./schema";
import { openDatabase } from "@/db/open-database";

let dbInstance: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  // Reuse this bundle's wrapper only while the shared connection is open.
  if (dbInstance?.$client.open) return dbInstance;

  /* v8 ignore start -- server-only guard; window is always undefined under the node test env */
  if (typeof window !== "undefined") {
    throw new Error("SQLite can only be used on the server");
  }
  /* v8 ignore stop */

  // Same directory as `dataDir()` in `@/lib/config`. A module may not import
  // from `lib/` (docs/design/modules.md), so the default is repeated here.
  const dataDir = process.env.DATABASE_URL ?? "/home/bridgebox/data";
  if (!fs.existsSync(/*turbopackIgnore: true*/ dataDir))
    fs.mkdirSync(/*turbopackIgnore: true*/ dataDir, { recursive: true });

  const dbFile = path.join(dataDir, "movements.db");
  const sqlite = openDatabase(dbFile);
  dbInstance = drizzle(sqlite, { schema });

  return dbInstance;
}
