import type { BridgeTimerEngine } from "@/modules/timer";
import type { SectionLetter } from "@/model/participants";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { reloadSavedEngine } from "@/services/timer/engine-store";
import { cancelGameSchedule, scheduleGame } from "@/services/timer/scheduler";
import type { TimerBroadcast } from "@/services/timer/promote-timer";
import { logger } from "@/lib/log";

/**
 * Save a section's timer after a change to its engine.
 *
 * The saved state is the authority. When the save fails, the section is put
 * back to what is saved before the error is rethrown: the changed engine is
 * dropped and read back from the database, devices are told that state, and
 * its phase change is re-armed if it is running. So a failed change is never
 * served, broadcast or built on by a later command, and nothing is armed for
 * a state that was not saved. With no socket server (`broadcast` null) there
 * is nobody to tell and nothing is re-armed: the server's start re-arms every
 * running timer from what is saved (`resumeTimersAtStartup`).
 */
export async function saveTimer(
  gameId: string,
  section: SectionLetter,
  engine: BridgeTimerEngine,
  broadcast: TimerBroadcast | null,
): Promise<void> {
  try {
    await updateTimerState(gameId, section, engine.getState());
  } catch (err) {
    try {
      cancelGameSchedule(gameId, section);
      const saved = await reloadSavedEngine(gameId, section, engine);
      if (saved && broadcast) {
        broadcast(gameId, section, saved.getState());
        scheduleGame(gameId, section, saved, { updateTimerState, broadcast });
      }
    } catch (restoreErr) {
      logger.error(
        { err: restoreErr, gameId, section },
        "Failed to restore the saved timer after a failed save",
      );
    }
    throw err;
  }
}
