import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getDb } from "@/modules/movement-catalog/storage/db";

export async function runCatalogMigrations() {
  const db = getDb();
  await migrate(db, { migrationsFolder: "./drizzle/movements" });
  console.log("Movement migrations complete");
}
