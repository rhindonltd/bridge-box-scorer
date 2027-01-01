import "server-only";
import { getIO } from "@/socket/websocket";
import { clearSectionTimer } from "@/services/timer/clear-section-timer";
import { broadcastTimerCleared } from "@/socket/handlers/timer/broadcast-timer";
import {
  SelectedMovement,
  selectedMovementsEqual,
} from "@/model/selected-movement";
/**
 * A section's movement was just written. When it actually changed from
 * `previous`, the section timer's round structure is stale: remove the timer
 * (its pending phase change, in-memory engine and saved state), whether or
 * not a socket server is running, then tell that section's timer room to
 * reset (`timer:cleared`, the timer's own live channel) when one is.
 *
 * The caller notifies the game's screens itself (`game:changed`, topic
 * `game`).
 */
export async function resetTimerIfMovementChanged(
  gameId: string,
  section: string,
  previous: SelectedMovement | null,
  next: SelectedMovement | null,
): Promise<void> {
  if (selectedMovementsEqual(previous, next)) return;
  await clearSectionTimer(gameId, section);
  const io = getIO();
  if (io) broadcastTimerCleared(io, gameId, section);
}
