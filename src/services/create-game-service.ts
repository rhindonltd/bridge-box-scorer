import "server-only";
import type { Logger } from "pino";
import type { BridgeGame, NewBridgeGame } from "@/db/game-index/schema";
import { createBridgeGame } from "@/db/game-index/actions/create-game";
import { deleteBridgeGame } from "@/db/game-index/actions/delete-game";
import { createGameDb } from "@/db/games/actions/create-game-db";
import { removeGameDb } from "@/db/games/actions/remove-game-db";
import { createLoginSession } from "@/db/system/actions/create-login-session";

/**
 * Create a game: its row in the game index, its own database (migrated, with
 * section A), and a director session for the device that created it. Returns
 * the game and the director token.
 *
 * All or nothing. The three writes go to three different databases, so no
 * single transaction covers them; when a later step fails, the earlier ones
 * are undone before the error is passed on. Otherwise a failure would leave a
 * game listed under Create Game with no database behind it, or a game with no
 * director, which nobody could open, manage or delete.
 */
export async function createGame(
  details: NewBridgeGame,
  log: Logger,
): Promise<{ game: BridgeGame; directorToken: string }> {
  const game = await createBridgeGame(details);
  // `createGameDb` removes its own half-made file when it fails, and refuses
  // (without touching) a database that already exists; so the database is
  // only ours to remove once it has been created.
  let dbCreated = false;
  try {
    await createGameDb(game.gameId, game.tables);
    dbCreated = true;
    // The creator automatically becomes the director for this game.
    const directorToken = crypto.randomUUID();
    await createLoginSession({
      token: directorToken,
      gameId: game.gameId,
      role: "DIRECTOR",
    });
    return { game, directorToken };
  } catch (err) {
    await undoCreate(game.gameId, dbCreated, log);
    throw err;
  }
}

/** Remove what a failed create wrote. Best-effort: each step is tried. */
async function undoCreate(gameId: string, dbCreated: boolean, log: Logger) {
  if (dbCreated) {
    try {
      removeGameDb(gameId);
    } catch (err) {
      log.error({ err, gameId }, "Could not remove a half-created game's db");
    }
  }
  try {
    await deleteBridgeGame(gameId);
  } catch (err) {
    log.error({ err, gameId }, "Could not remove a half-created game");
  }
}
