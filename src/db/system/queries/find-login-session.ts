import path from "path";
import fs from "fs";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq } from "drizzle-orm";
import * as schema from "@/db/system/schema";
import { openDatabase } from "@/db/open-database";
import { dataDir } from "@/lib/config";

let dbInstance: ReturnType<typeof drizzle<typeof schema>> | null = null;

/**
 * Synchronous, schema-aware DB access for use in Socket.IO middleware.
 * Socket.IO middleware must call next() synchronously, so we use better-sqlite3
 * directly rather than the async getDb() helper.
 *
 * The wrapper is cached: this is a hot path (invoked on every director-gated
 * socket action). It shares the process's one connection to `system.db` (see
 * `openDatabase`) with the system `getDb()`.
 */
export function getSystemDb() {
  // Reuse this bundle's wrapper only while the shared connection is open.
  if (dbInstance?.$client.open) return dbInstance;

  const dir = dataDir();
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir))
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });

  const dbFile = path.join(dir, "system.db");
  const sqlite = openDatabase(dbFile);
  dbInstance = drizzle(sqlite, { schema });
  return dbInstance;
}

export function findLoginSession(token: string) {
  const db = getSystemDb();
  const result = db
    .select()
    .from(schema.loginSessions)
    .where(eq(schema.loginSessions.token, token))
    .get();
  return result ?? null;
}
