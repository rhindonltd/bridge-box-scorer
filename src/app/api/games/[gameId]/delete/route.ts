import { deleteBridgeGame } from "@/db/game-index/actions/delete-game";
import { removeGameDb } from "@/db/games/actions/remove-game-db";
import { deleteDirectorSessionsForGame } from "@/db/system/actions/purge-login-sessions";
import { withDirectorEditRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { broadcastGameDeleted } from "@/socket/broadcast/game-deleted-broadcast";

export const DELETE = withDirectorEditRoute(async ({ gameId, log }) => {
  // Tell everyone currently viewing this game (players, director, room
  // displays) that it is gone, so their screens show "not found" live. Emitted
  // BEFORE the row/db are removed — the emit only needs the room name, and
  // doing it first means the notification can't be lost if deletion throws.
  broadcastGameDeleted(gameId);

  // The game row lives in the game-index database, NOT the per-game database
  // that `withDirectorEditRoute`/`withGameRoute` resolves. Delete it from the
  // index, then remove the per-game SQLite file from disk.
  await deleteBridgeGame(gameId);
  removeGameDb(gameId);

  // The game is gone, so its director tokens are dead weight. Failing to remove
  // them must not report the deletion as failed.
  try {
    await deleteDirectorSessionsForGame(gameId);
  } catch (err) {
    log.warn({ err, gameId }, "Could not remove the deleted game's sessions");
  }
  return success({});
});
