import "server-only";
import { clearTimerState } from "@/db/games/actions/clear-timer-state";
import { clearEngine } from "@/services/timer/engine-store";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import type { SectionLetter } from "@/model/participants";
/**
 * Remove a section's timer entirely: its pending phase change, its in-memory
 * engine and its saved state. After this the section has no timer until one
 * is configured again.
 *
 * It needs no socket server: telling the section's timer room
 * (`timer:cleared`) is the caller's job, and only when a server is running.
 * The pending phase change is cancelled first, so it cannot fire on the old
 * engine and write the cleared timer back.
 */
export async function clearSectionTimer(
  gameId: string,
  section: SectionLetter,
): Promise<void> {
  cancelGameSchedule(gameId, section);
  clearEngine(gameId, section);
  await clearTimerState(gameId, section);
}
