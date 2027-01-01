import { withDirectorRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { respondToActionError } from "@/lib/api/client-error";
import { checkFinalise } from "@/services/finalise-game-service";
import {
  finaliseGame,
  reopenGame,
} from "@/db/game-index/actions/set-finalised";
import {
  notifyGameChanged,
  notifyGamesChanged,
} from "@/socket/broadcast/game-changed";
import { failure } from "@/lib/api/failure";
import { pauseGameTimers } from "@/services/timer/pause-game-timers";
import { getIO } from "@/socket/websocket";
import { makeTimerBroadcaster } from "@/socket/handlers/timer/broadcast-timer";

/**
 * POST /api/games/[gameId]/finalise — finalise a game (director-only).
 *
 * Re-runs the finalise check server-side (never trusting the client) and only
 * marks the game finalised when every game problem is resolved. A finalised
 * game is read-only, leaves Manage Games / Join / Display and appears under
 * Export Game. Its running section timers are paused (`pauseGameTimers`).
 * Returns 409 with the blocking `problems` otherwise.
 */
export const POST = withDirectorRoute(async ({ gameId, db }) => {
  try {
    const check = await checkFinalise(gameId, db);
    if (!check.canFinalise) {
      return failure("Game cannot be finalised", 409, {
        problems: check.problems,
      });
    }
    await finaliseGame(gameId);
    // The session is over: stop its clocks where they are. Reopening leaves
    // them paused.
    const io = getIO();
    await pauseGameTimers(gameId, io ? makeTimerBroadcaster(io) : null);
    notifyGameChanged(gameId, ["game"]);
    notifyGamesChanged();
    return success({});
  } catch (err) {
    return respondToActionError(err, `Failed to finalise game ${gameId}:`);
  }
});

/**
 * DELETE /api/games/[gameId]/finalise — reopen a finalised game (director-only).
 * Clears the finalised flag so the game is editable and listed again. Its
 * timers stay paused: the director resumes one from its controls if play
 * continues. Idempotent: reopening an open game succeeds.
 */
export const DELETE = withDirectorRoute(async ({ gameId }) => {
  try {
    await reopenGame(gameId);
    notifyGameChanged(gameId, ["game"]);
    notifyGamesChanged();
    return success({});
  } catch (err) {
    return respondToActionError(err, `Failed to reopen game ${gameId}:`);
  }
});
