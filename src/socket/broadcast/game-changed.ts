import "server-only";

import type { Server } from "socket.io";
import { getIO } from "@/socket/websocket";
import { Rooms } from "@/socket/rooms";
import { SocketEvents, type GameChanged } from "@/socket/socket-events";

/**
 * Tell every device in a game's room that some of the game's server-owned
 * state has changed, so each screen showing it asks the server again over
 * HTTP. This is the one notification for that: it names what changed and
 * carries none of the new state.
 *
 * Call it only after the change has been committed, so a device that asks at
 * once reads the new state. It is a hint to refresh, never the source of truth,
 * and nothing depends on it for correctness: the score cache detects changes
 * from the database itself (`gameDataRevision`), and a device that misses a
 * notification (asleep, reconnecting) asks again when it reconnects.
 *
 * Socket handlers pass their own `io`; HTTP routes omit it and the running
 * server is found with `getIO()`. Does nothing when no server is running (a
 * script, a unit test).
 */
export function notifyGameChanged(
  gameId: string,
  topics: GameChanged["topics"],
  io: Server | null = getIO(),
): void {
  if (!io) return;
  const payload: GameChanged = { gameId, topics };
  io.to(Rooms.game(gameId)).emit(SocketEvents.GAME_CHANGED, payload);
}
