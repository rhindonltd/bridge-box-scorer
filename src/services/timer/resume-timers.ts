import "server-only";
import { findAllGames } from "@/db/game-index/queries/find-all-games";
import { findAllTimerStates } from "@/db/games/queries/find-timer-state";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { saveTimer } from "@/services/timer/save-timer";
import { reconcileDrawnRound } from "@/services/timer/reconcile-drawn-round";
import { getEngine } from "@/services/timer/engine-store";
import { scheduleGame } from "@/services/timer/scheduler";
import type { TimerBroadcast } from "@/services/timer/promote-timer";
import type { TimerState } from "@/modules/timer";
import type { SectionLetter } from "@/model/participants";
import { logger } from "@/lib/log";

/**
 * Whether a saved timer was counting down a timed phase when the server
 * stopped. A paused, finished or not-yet-started timer needs nothing, and a
 * Swiss timer waiting for the next draw has no timed end.
 */
function wasCountingDown(state: TimerState): boolean {
  return (
    state.isRunning &&
    state.phase !== null &&
    state.phase !== "finished" &&
    state.phase !== "awaitingDraw"
  );
}

/**
 * Pick up the session timers that were running when the server stopped (a
 * software restart, a crash or a power cut).
 *
 * The saved state records when the current phase started, and the Bridge
 * Box's clock keeps time while it is off, so the time left is still right.
 * What a restart loses is the in-memory step that moves a timer on when its
 * phase ends. For each section of each started, open game:
 *
 * - time left: re-arm that step, so the timer carries on as if the box had
 *   never stopped;
 * - the phase ran out while the box was down: pause it at 0:00 and flag it
 *   (`pausedByRestart`) rather than jump on unseen. The director resumes when
 *   the room is ready.
 *
 * Best-effort: a failure is logged and the next section is tried, so one bad
 * timer never stops the server starting or the other timers resuming.
 */
/**
 * A Swiss timer is brought up to date with the draws made before it resumes:
 * a draw whose record in the timer was not saved still counts. Returns the
 * state to resume from (saved and pushed when it changed).
 */
async function reconcileSwissTimer(
  gameId: string,
  section: SectionLetter,
  state: TimerState,
  broadcast: TimerBroadcast,
): Promise<TimerState> {
  if (!state.requiresDrawBetweenRounds) return state;
  const engine = (await getEngine(gameId, section))!;
  if ((await reconcileDrawnRound(gameId, section, engine)) === "unchanged") {
    return state;
  }
  await saveTimer(gameId, section, engine, broadcast);
  broadcast(gameId, section, engine.getState());
  return engine.getState();
}
export async function resumeTimersAtStartup(
  broadcast: TimerBroadcast,
): Promise<void> {
  let games;
  try {
    games = await findAllGames();
  } catch (err) {
    logger.error({ err }, "Failed to list games to resume their timers");
    return;
  }
  for (const { gameId } of games) {
    let saved: Awaited<ReturnType<typeof findAllTimerStates>>;
    try {
      saved = await findAllTimerStates(gameId);
    } catch (err) {
      logger.error({ err, gameId }, "Failed to read timers to resume");
      continue;
    }
    for (const [section, state] of saved) {
      try {
        const current = await reconcileSwissTimer(
          gameId,
          section,
          state,
          broadcast,
        );
        if (!wasCountingDown(current)) continue;
        const engine = (await getEngine(gameId, section))!;
        if (engine.getRemainingMs() > 0) {
          scheduleGame(gameId, section, engine, {
            updateTimerState,
            broadcast,
          });
          logger.info({ gameId, section }, "Timer resumed after restart");
          continue;
        }
        engine.pauseAfterRestart();
        await saveTimer(gameId, section, engine, broadcast);
        broadcast(gameId, section, engine.getState());
        logger.warn(
          { gameId, section },
          "Timer ran out while the server was down; paused for the director",
        );
      } catch (err) {
        logger.error({ err, gameId, section }, "Failed to resume timer");
      }
    }
  }
}
