import { deleteBridgeGame } from "@/db/game-index/actions/delete-game";
import { removeGameDb } from "@/db/games/actions/remove-game-db";
import { deleteDirectorSessionsForGame } from "@/db/system/actions/purge-login-sessions";
import { withDirectorEditRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import {
  notifyGameChanged,
  notifyGamesChanged,
} from "@/socket/broadcast/game-changed";

export const DELETE = withDirectorEditRoute(async ({ gameId, log }) => {
  // The game row lives in the game-index database, NOT the per-game database
  // that `withDirectorEditRoute`/`withGameRoute` resolves. Delete it from the
  // index, then remove the per-game SQLite file from disk.
  await deleteBridgeGame(gameId);
  removeGameDb(gameId);
  // Now that it is gone, tell everyone viewing the game (players, the
  // director, room displays), whose screens ask again and show "not found",
  // and the lobby screens, which drop it from their lists.
  notifyGameChanged(gameId, ["game"]);
  notifyGamesChanged();

  // The game is gone, so its director tokens are dead weight. Failing to remove
  // them must not report the deletion as failed.
  try {
    await deleteDirectorSessionsForGame(gameId);
  } catch (err) {
    log.warn({ err, gameId }, "Could not remove the deleted game's sessions");
  }
  return success({});
});
