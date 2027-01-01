import "server-only";
import { getIO } from "@/socket/websocket";
import { clearTimerState } from "@/db/games/actions/clear-timer-state";
import { clearEngine } from "@/services/timer/game-store";
import { broadcastTimerCleared } from "@/socket/handlers/timer/broadcast-timer";
import {
  SelectedMovement,
  selectedMovementsEqual,
} from "@/model/selected-movement";
/**
 * A section's movement was just written. When it actually changed from
 * `previous`, the section timer's round structure is stale: clear the
 * persisted timer state and the in-memory engine, and tell that section's
 * timer room to reset (`TIMER_CLEARED`, the timer's own live channel).
 *
 * The caller notifies the game's screens itself (`game:changed`, topic
 * `game`). Does nothing when the server is not running (a script, a unit
 * test).
 */
export async function resetTimerIfMovementChanged(
  gameId: string,
  section: string,
  previous: SelectedMovement | null,
  next: SelectedMovement | null,
): Promise<void> {
  const io = getIO();
  if (!io) return;
  if (selectedMovementsEqual(previous, next)) return;
  await clearTimerState(gameId, section);
  clearEngine(gameId, section);
  broadcastTimerCleared(io, gameId, section);
}
