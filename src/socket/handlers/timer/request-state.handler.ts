import { Server, Socket } from "socket.io";
import { z } from "zod";
import { SocketEvents } from "@/socket/socket-events";
import { getEngine } from "@/services/timer/engine-store";
import { Rooms } from "@/socket/rooms";
import { registerHandler } from "@/socket/handlers/handler-wrapper";
import { buildTimerSyncPayload } from "../../broadcast/timer-sync";

const payloadSchema = z.object({
  gameId: z.string().min(1),
  section: z.string().min(1),
});

type TimerSnapshot = ReturnType<typeof buildTimerSyncPayload> | null;

/**
 * Read-only request for a section's current timer snapshot. Joins that
 * section's timer room (so future `timer:sync` pushes reach this client) and
 * returns the current timer state on the acknowledgement callback, or `null`
 * when the section has no timer. Used by the TimerProvider to load its state
 * on mount and on every reconnect, so `null` is an answer ("there is no
 * timer": a device that missed a `timer:cleared` while offline drops its old
 * timer). No director auth: reading timer state is public. A matching
 * `timer:leave` leaves the room on unmount / section change.
 *
 * A failure loading the timer is a refusal (the wrapper logs it and acks
 * `{ success: false }`), never `null`: the client keeps what it shows rather
 * than wiping a live timer over a read error.
 */
export function registerRequestStateHandler(socket: Socket, io: Server) {
  registerHandler<z.infer<typeof payloadSchema>, TimerSnapshot>(
    socket,
    io,
    SocketEvents.REQUEST_STATE_TIMER,
    {
      schema: payloadSchema,
      handler: async ({ payload, ack }) => {
        const { gameId, section } = payload;
        // Join first so a push that races the ack still reaches this client.
        // Pushes and the ack share one connection, so they arrive in the order
        // they were sent, and the snapshot is built from the live engine when
        // the ack is sent: it is never older than a push sent before it.
        socket.join(Rooms.timer(gameId, section));
        const engine = await getEngine(gameId, section);
        const snapshot = engine
          ? buildTimerSyncPayload(section, engine.getState())
          : null;
        ack({ success: true, data: snapshot });
      },
    },
  );

  socket.on(SocketEvents.LEAVE_TIMER, (payload: unknown) => {
    const parsed = payloadSchema.safeParse(payload);
    if (!parsed.success) return;
    socket.leave(Rooms.timer(parsed.data.gameId, parsed.data.section));
  });
}
