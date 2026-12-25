import "server-only";
import type { Server } from "socket.io";
import { getDb } from "@/db/games";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { DirectorRooms } from "@/socket/rooms";
import { SocketEvents } from "@/socket/socket-events";
import { readSwissDrawStatus } from "@/services/swiss-draw-status-service";
import type { SwissDrawStatusPayload } from "@/model/swiss-draw-status";

/**
 * Tell the game's director devices whether each Swiss section's next round can
 * be drawn, so a director screen can prompt to draw it, or close the prompt
 * once the round is drawn or a result is reopened. Sent to the director room
 * only, which a device joins by proving its director token, so players never
 * receive it.
 *
 * Called after every result change and after every draw. Occupancy-gated like
 * the other live pushes: nothing is read when no director device is connected
 * or the game is not a Swiss event. Directors also request the status on
 * mount and on reconnect, so a missed push is never lost.
 */
export async function pushSwissDrawStatus(
  io: Server,
  gameId: string,
): Promise<void> {
  const room = DirectorRooms.game(gameId);
  if (!io.sockets.adapter.rooms.get(room)?.size) return;
  const game = await findGameById(gameId);
  if (game?.eventFormat !== "SWISS") return;
  const db = await getDb(gameId);
  if (!db) return;
  const payload: SwissDrawStatusPayload = {
    gameId,
    statuses: await readSwissDrawStatus(db),
  };
  io.to(room).emit(SocketEvents.SWISS_DRAW_STATUS, payload);
}
