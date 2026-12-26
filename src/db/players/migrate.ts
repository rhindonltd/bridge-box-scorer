import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getDb } from "@/db/players";

export async function runPlayersMigrations() {
  const db = getDb();
  await migrate(db, { migrationsFolder: "./drizzle/players" });
  console.log("Player migration complete");
}
