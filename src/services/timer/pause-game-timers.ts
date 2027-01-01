import "server-only";
import { findAllTimerStates } from "@/db/games/queries/find-timer-state";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { getEngine, isCurrentEngine } from "@/services/timer/game-store";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import type { TimerBroadcast } from "@/services/timer/promote-timer";
import { logger } from "@/lib/log";
/**
 * Pause every running section timer of a game (the game was finalised): its
 * pending phase change is cancelled, it stops with the time it had left, the
 * paused state is saved, and each section's timer room is told (`timer:sync`)
 * when a socket server is running (`broadcast`). A timer that is not running
 * is left as it is.
 *
 * Nothing resumes them: reopening the game leaves them paused, and the
 * director restarts a timer from its controls if play continues.
 *
 * Best-effort per section, like promotion at the start: the finalise has
 * already been saved, so a section that fails to pause is logged and the
 * others are still paused.
 */
export async function pauseGameTimers(
  gameId: string,
  broadcast: TimerBroadcast | null,
): Promise<void> {
  let saved: Awaited<ReturnType<typeof findAllTimerStates>>;
  try {
    saved = await findAllTimerStates(gameId);
  } catch (err) {
    logger.error({ err, gameId }, "Failed to read timers to pause");
    return;
  }
  for (const section of saved.keys()) {
    try {
      const engine = await getEngine(gameId, section);
      if (!engine || !isCurrentEngine(gameId, section, engine)) continue;
      if (!engine.getState().isRunning) continue;
      cancelGameSchedule(gameId, section);
      engine.pause();
      await updateTimerState(gameId, section, engine.getState());
      if (broadcast && isCurrentEngine(gameId, section, engine)) {
        broadcast(gameId, section, engine.getState());
      }
    } catch (err) {
      logger.error({ err, gameId, section }, "Failed to pause timer");
    }
  }
}
