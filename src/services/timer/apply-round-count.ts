import "server-only";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { getEngine, isCurrentEngine } from "@/services/timer/game-store";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import type { TimerBroadcast } from "@/services/timer/promote-timer";
import type { SectionLetter } from "@/model/participants";
/**
 * A Swiss section's configured round count changed to `totalRounds` (only the
 * count: every round already drawn keeps its meaning). The section's timer is
 * kept and told the new count (`engine.applyRoundCount`): a timer waiting for
 * a round the event no longer has is finished; a finished timer stays
 * finished until the director accepts another draw; any countdown carries on,
 * and a round that is now the last ends the session when its play ends. The
 * state is saved and, when a socket server is running (`broadcast`), pushed.
 *
 * The caller refuses a count below the rounds already drawn. A no-op when the
 * section has no timer.
 */
export async function applyTimerRoundCount(
  gameId: string,
  section: SectionLetter,
  totalRounds: number,
  broadcast: TimerBroadcast | null,
): Promise<void> {
  const engine = await getEngine(gameId, section);
  if (!engine || !isCurrentEngine(gameId, section, engine)) return;
  if (engine.applyRoundCount(totalRounds)) {
    // Finished: nothing is pending any more.
    cancelGameSchedule(gameId, section);
  }
  await updateTimerState(gameId, section, engine.getState());
  if (broadcast && isCurrentEngine(gameId, section, engine)) {
    broadcast(gameId, section, engine.getState());
  }
}
