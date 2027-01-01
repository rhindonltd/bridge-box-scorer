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
 * Pass `sections` only when the change is known to touch just those sections
 * (see `GameChanged`); leave it out when in doubt, and every section's screens
 * ask again.
 *
 * Socket handlers pass their own `io`; HTTP routes omit it and the running
 * server is found with `getIO()`. Does nothing when no server is running (a
 * script, a unit test).
 */
export function notifyGameChanged(
  gameId: string,
  topics: GameChanged["topics"],
  io: Server | null = getIO(),
  sections?: string[],
): void {
  if (!io) return;
  const payload: GameChanged = sections
    ? { gameId, topics, sections }
    : { gameId, topics };
  io.to(Rooms.game(gameId)).emit(SocketEvents.GAME_CHANGED, payload);
}
/**
 * Tell every connected device that the list of games changed (a game created,
 * deleted, finalised or reopened, or its date changed), so a lobby screen asks
 * again over HTTP. It goes to every socket, because the lobby screens are not
 * in any game's room; it carries nothing, and only the lobby screens listen.
 * Call it after the change is committed.
 */
export function notifyGamesChanged(io: Server | null = getIO()): void {
  io?.emit(SocketEvents.GAMES_CHANGED);
}
