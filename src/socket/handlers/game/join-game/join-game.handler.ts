import { Server, Socket } from "socket.io";
import { z } from "zod";
import { SocketEvents } from "@/socket/socket-events";
import { Rooms } from "@/socket/rooms";
import { registerHandler } from "@/socket/handlers/handler-wrapper";

const payloadSchema = z.object({
  gameId: z.string().min(1),
});
/**
 * Join a game's room, where its `game:changed` notifications are sent.
 *
 * This handler is intentionally "dumb": it only manages room membership. Screens
 * that need current feature state (e.g. the timer) load it via their own
 * feature-scoped request (see `timer:requestState`) rather than having every
 * join replay every feature's state.
 */
export function registerJoinGameHandler(socket: Socket, io: Server) {
  registerHandler(socket, io, SocketEvents.JOIN_GAME, {
    schema: payloadSchema,
    handler: async ({ payload, ack }) => {
      socket.join(Rooms.game(payload.gameId));

      ack({ success: true, data: undefined });
    },
  });
}
