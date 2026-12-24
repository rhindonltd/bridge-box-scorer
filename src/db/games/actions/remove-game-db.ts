import "server-only";
import fs from "fs";
import { closeDb, gameDbFile } from "@/db/games";

/**
 * Close a game's database and remove its files: the database and its WAL
 * (`-wal`) and shared-memory (`-shm`) files. Removing only the `.db` would
 * leave those two behind for good. The connection is closed first so SQLite
 * doesn't recreate the side files. Files already gone are skipped.
 */
export function removeGameDb(gameId: string): void {
  closeDb(gameId);
  // An id that isn't a safe file name has no files to remove.
  const dbFile = gameDbFile(gameId);
  if (!dbFile) return;
  for (const file of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`]) {
    if (fs.existsSync(/*turbopackIgnore: true*/ file)) {
      fs.unlinkSync(/*turbopackIgnore: true*/ file);
    }
  }
}
