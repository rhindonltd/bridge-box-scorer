import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getDb } from "@/db/system";

export async function runSystemMigrations() {
  const db = getDb();
  await migrate(db, { migrationsFolder: "./drizzle/system" });
  console.log("System migrations complete");
}
