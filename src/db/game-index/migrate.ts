import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getDb } from "@/db/game-index";

export async function runGameIndexMigrations() {
  const db = getDb();
  await migrate(db, { migrationsFolder: "./drizzle/game-index" });
  console.log("Game index migrations complete");
}
