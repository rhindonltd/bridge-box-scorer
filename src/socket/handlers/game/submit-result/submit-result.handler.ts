import { Server, Socket } from "socket.io";
import { z } from "zod";
import { SocketEvents } from "@/socket/socket-events";
import { getDb } from "@/db/games";
import {
  recordResultEntry,
  type EntryOutcome,
} from "@/db/games/actions/record-result-entry";
import { BoardOutcome } from "@/model/score";
import type { Card } from "@/model/common";
import { parseSeat, PairSeat } from "@/model/participants";
import { seatSideAtBoard } from "@/db/games/queries/seat-side";
import { getBoardState } from "@/db/games/queries/get-board-state";
import { assertPlayer } from "@/socket/middleware/participant-auth";
import {
  registerHandler,
  HandlerError,
} from "@/socket/handlers/handler-wrapper";
import { notifyGameChanged } from "@/socket/broadcast/game-changed";

const payloadSchema = z.object({
  gameId: z.string().min(1),
  seat: z.string().min(1),
  token: z.string().optional(),
  roundNumber: z.number().int().positive(),
  tableNumber: z.number().int().positive(),
  boardNumber: z.number().int().positive(),
  // The board result is a domain-encoded string (validated downstream by the
  // scoring model); accept it as an opaque outcome here.
  result: z.custom<BoardOutcome>(),
  // Optional opening lead, e.g. "SA" (suit then rank).
  lead: z
    .string()
    .regex(/^[SHDC][AKQJT98765432]$/)
    .nullish(),
});

export function registerSubmitResultHandler(socket: Socket, io: Server) {
  registerHandler<z.infer<typeof payloadSchema>>(
    socket,
    io,
    SocketEvents.SUBMIT_RESULT,
    {
      blockWhenFinalised: true,
      schema: payloadSchema,
      handler: async ({ payload, ack, log }) => {
        const {
          gameId,
          seat,
          token,
          roundNumber,
          tableNumber,
          boardNumber,
          result,
          lead,
        } = payload;

        // Verify the submission carries the seat's player token before any read
        // or write. assertPlayer acks its own Unauthorized failure via the
        // guarded ack, then we stop.
        if (!(await assertPlayer(gameId, seat, token, ack))) {
          return;
        }

        // The seat is section-qualified (e.g. "A1NS"); its section scopes every
        // board / submission lookup so sections sharing a table number don't
        // collide.
        const { section } = parseSeat(seat as PairSeat);
        const db = getDb(gameId);
        if (!db) {
          throw new HandlerError("Game not found");
        }
        const board = { section, roundNumber, tableNumber, boardNumber };
        const state = await getBoardState(db, board);
        // Nobody plays a sit-out board at that table this round.
        if (state?.status === "SIT_OUT") {
          throw new HandlerError("This board is a sit-out");
        }
        // The side the pair plays this board from: where its id sits on the
        // board row, which need not be its seat's direction (a Howell, or the
        // second stanza of a head-to-head teams match). A pair may only enter
        // a result for a board it plays: the same rows its schedule is built
        // from.
        const side = state && (await seatSideAtBoard(db, seat, board));
        if (!state || !side) {
          throw new HandlerError("This board is not on your schedule");
        }
        // Store the entry and, if both pairs now agree, record the result, in
        // one transaction (`recordResultEntry`). It also refuses a board
        // already confirmed, ruled on by the director, or missed by an absent
        // pair. Everything below it reacts only to what it committed.
        let outcome: EntryOutcome;
        try {
          outcome = await recordResultEntry(db, {
            ...board,
            side,
            result,
            lead: (lead ?? null) as Card | null,
          });
        } catch (err) {
          log.error({ err, gameId, seat }, "Failed to store board submission");
          throw new HandlerError("Failed to submit result");
        }
        if (outcome.status === "closed") {
          throw new HandlerError("This board already has a result");
        }

        // The submitter's entry is committed: ack now. Everything below is a
        // notification; the wrapper's single-ack guard means a failure there is
        // logged, never re-acked.
        ack({ success: true, data: undefined });

        if (outcome.status === "pending") {
          return;
        }

        // Both entries stay pending and disagree: the seats at the table read
        // their position again and show the clash. Confirmed: the result is on
        // the board and the entries are gone, so the seats move on and the
        // results screens read the results again. Either way only this
        // section's seats are concerned.
        notifyGameChanged(
          gameId,
          [outcome.status === "mismatch" ? "entries" : "results"],
          io,
          [section],
        );
      },
    },
  );
}
