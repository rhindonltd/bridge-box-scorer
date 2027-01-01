import { SocketEvents } from "@/socket/socket-events";
import { Server, Socket } from "socket.io";
import { z } from "zod";
import { registerHandler } from "@/socket/handlers/handler-wrapper";
import { makeDirectorTimerRunner } from "./with-director-timer";
import { directorTimerFields } from "./payload";
import { reconcileDrawnRound } from "@/services/timer/reconcile-drawn-round";

const payloadSchema = z.object(directorTimerFields);

export function registerStartTimerHandler(socket: Socket, io: Server) {
  const runCommand = makeDirectorTimerRunner(io);

  registerHandler(socket, io, SocketEvents.START_TIMER, {
    schema: payloadSchema,
    handler: async ({ payload, ack }) => {
      await runCommand(payload, async (engine) => {
        // A Swiss timer waiting for a draw that has already been made (its
        // own record of it was not saved) starts that round's move instead.
        const drawn = await reconcileDrawnRound(
          payload.gameId,
          payload.section,
          engine,
        );
        if (drawn !== "started") engine.start();
      });
      ack({ success: true, data: undefined });
    },
  });
}
