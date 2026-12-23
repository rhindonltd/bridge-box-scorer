import "server-only";
import fs from "fs";
import path from "path";
import { closeDb } from "@/db/games";
import { gamesDir } from "@/lib/config";

/**
 * Close a game's database and remove its files: the database and its WAL
 * (`-wal`) and shared-memory (`-shm`) files. Removing only the `.db` would
 * leave those two behind for good. The connection is closed first so SQLite
 * doesn't recreate the side files. Files already gone are skipped.
 */
export function removeGameDb(gameId: string): void {
  closeDb(gameId);
  const dbFile = path.join(gamesDir(), `${gameId}.db`);
  for (const file of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`]) {
    if (fs.existsSync(/*turbopackIgnore: true*/ file)) {
      fs.unlinkSync(/*turbopackIgnore: true*/ file);
    }
  }
}
