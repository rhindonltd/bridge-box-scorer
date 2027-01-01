import { withDirectorEditRoute } from "@/lib/api/director-route";
import {
  notifyGameChanged,
  notifyGamesChanged,
} from "@/socket/broadcast/game-changed";
import { success } from "@/lib/api/success";
import { respondToActionError } from "@/lib/api/client-error";
import { startGame } from "@/services/start-game-service";
import { promoteTimerAtGameStart } from "@/services/timer/promote-timer";
import { getIO } from "@/socket/websocket";
import { makeTimerBroadcaster } from "@/socket/handlers/timer/broadcast-timer";
import { moveEventDateToToday } from "@/db/game-index/actions/move-event-date-to-today";
import { localDateOnly } from "@/model/event-date";
import { logger } from "@/lib/log";
import { failure } from "@/lib/api/failure";

/**
 * POST /api/games/[gameId]/start — start a game (director-only).
 *
 * Re-runs the start-check server-side (never trusting the client) and, only when
 * the seating validly matches the selected movement, materializes the boards and
 * assignments (with any single sit-out applied). On success, promotes any timer
 * configured during setup and notifies the game's screens (`game:changed`) so
 * they move into the running game. A game set up on an earlier day has its
 * event date moved to today (and its BridgeWebs event cleared) before the
 * notification, so exports carry the day it was played.
 *
 * Returns 409 with the blocking `problems` when the game is not in a startable
 * state.
 */
// A game goes create → play → finalise, so a finalised game is refused (409)
// before anything else runs.
export const POST = withDirectorEditRoute(async ({ gameId }) => {
  try {
    const validation = await startGame(gameId);

    if (!validation.canStart) {
      return failure("Game cannot be started", 409, {
        problems: validation.problems,
      });
    }

    // The game is played today. Best-effort: the game has already started, so
    // a failure here is logged rather than reported as a failed start.
    try {
      const { changed } = await moveEventDateToToday(
        gameId,
        localDateOnly(new Date()),
      );
      if (changed) {
        logger.info({ gameId }, "Moved event date to today at game start");
        // A game from an earlier day now joins the lobby's list of today's
        // games.
        notifyGamesChanged();
      }
    } catch (err) {
      logger.error({ err, gameId }, "Failed to move event date at game start");
    }
    // If the director configured a timer during setup, start it running now.
    // Best-effort and only when a live server is available; never blocks start.
    const io = getIO();
    if (io) {
      await promoteTimerAtGameStart(gameId, makeTimerBroadcaster(io));
    }

    notifyGameChanged(gameId, ["game", "results"]);

    return success({});
  } catch (err) {
    return respondToActionError(err, `Failed to start game ${gameId}:`);
  }
});
