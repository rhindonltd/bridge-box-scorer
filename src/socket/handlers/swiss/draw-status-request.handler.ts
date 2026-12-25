import { Server, Socket } from "socket.io";
import { z } from "zod";
import { SocketEvents } from "@/socket/socket-events";
import {
  registerHandler,
  HandlerError,
} from "@/socket/handlers/handler-wrapper";
import { validateDirectorToken } from "@/services/security/validate-director-token";
import { getDb } from "@/db/games";
import { readSwissDrawStatus } from "@/services/swiss-draw-status-service";
import type { SwissDrawStatus } from "@/model/swiss-draw-status";

const payloadSchema = z.object({
  gameId: z.string().min(1),
  directorToken: z.string().min(1),
});

/**
 * Director-only: the draw status of each Swiss section (whether the next round
 * can be drawn), requested by director screens on mount and on reconnect so a
 * device that missed the `swiss:drawStatus` push still prompts. A game that is
 * not Swiss, or has not started, answers with no statuses.
 */
export function registerDrawStatusRequestHandler(socket: Socket, io: Server) {
  registerHandler<
    z.infer<typeof payloadSchema>,
    { statuses: SwissDrawStatus[] }
  >(socket, io, SocketEvents.REQUEST_SWISS_DRAW_STATUS, {
    schema: payloadSchema,
    handler: async ({ payload, ack }) => {
      const { gameId, directorToken } = payload;
      if (!validateDirectorToken(directorToken, gameId)) {
        throw new HandlerError("Unauthorized");
      }
      const db = await getDb(gameId);
      ack({
        success: true,
        data: { statuses: db ? await readSwissDrawStatus(db) : [] },
      });
    },
  });
}
