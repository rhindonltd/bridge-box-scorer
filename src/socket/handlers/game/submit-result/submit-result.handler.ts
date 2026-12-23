import { Server, Socket } from "socket.io";
import type { Logger } from "pino";
import { z } from "zod";
import { SocketEvents } from "@/socket/socket-events";
import { Rooms } from "@/socket/rooms";
import { Db, getDb } from "@/db/games";
import { BoardOutcome } from "@/model/score";
import type { Card } from "@/model/common";
import { parseSeat, PairSeat } from "@/model/participants";
import { createBoardSubmission } from "@/db/games/actions/create-submission";
import { findBoardSubmissions } from "@/db/games/queries/find-submissions";
import { seatSideAtBoard } from "@/db/games/queries/seat-side";
import { getBoardState } from "@/db/games/queries/get-board-state";
import { isAwaitingPlayers } from "@/model/game-types";
import { deleteBoardSubmissions } from "@/db/games/actions/delete-submissions";
import { confirmBoardResult } from "@/db/games/actions/set-board-result";
import { broadcastResultsChanged } from "@/socket/handlers/results/broadcast-results";
import { assertPlayer } from "@/socket/middleware/participant-auth";
import {
  registerHandler,
  HandlerError,
} from "@/socket/handlers/handler-wrapper";
import { reconcileSubmissions } from "@/modules/play-flow";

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
        const db = await getDb(gameId);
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
        // A board already confirmed, ruled on by the director, or missed by
        // an absent pair takes no more entries.
        if (!isAwaitingPlayers(state)) {
          throw new HandlerError("This board already has a result");
        }

        // Store the board submission. A failure here is in the submitter's own
        // path (before we ack success), so surface it as a submit failure.
        try {
          await createBoardSubmission(gameId, {
            section,
            roundNumber,
            tableNumber,
            boardNumber,
            side,
            result,
            lead: (lead ?? null) as Card | null,
          });
        } catch (err) {
          log.error({ err, gameId, seat }, "Failed to store board submission");
          throw new HandlerError("Failed to submit result");
        }

        // The submitter's own action succeeded — ack now. Everything below is a
        // downstream side-effect (confirm/mismatch/broadcast); the wrapper's
        // single-ack guard means a failure there is logged, never re-acked.
        ack({ success: true, data: undefined });

        // Reconcile the two sides' pending submissions. The dual-side
        // confirmation rule lives in a pure helper; this handler only reacts to
        // its verdict.
        const outcome = reconcileSubmissions(
          await findBoardSubmissions(gameId, section, tableNumber, roundNumber),
        );

        if (outcome.status === "pending") {
          return;
        }

        if (outcome.status === "mismatch") {
          // Keep the submissions pending and notify both sides of the clash.
          io.to(Rooms.game(gameId)).emit(SocketEvents.BOARD_MISMATCH, {
            gameId,
            section,
            roundNumber,
            tableNumber,
            nsBoardNumber: outcome.ns.boardNumber,
            nsResult: outcome.ns.result,
            nsLead: outcome.ns.lead,
            ewBoardNumber: outcome.ew.boardNumber,
            ewResult: outcome.ew.result,
            ewLead: outcome.ew.lead,
          });
          return;
        }

        // Confirmed: both sides agree. Persist the result, clear the pending
        // submissions, notify the room, and push recomputed snapshots.
        await confirmAndBroadcast(io, db, log, {
          gameId,
          section,
          roundNumber,
          tableNumber,
          boardNumber: outcome.boardNumber,
          result: outcome.result as BoardOutcome,
          lead: outcome.lead,
        });
      },
    },
  );
}

/**
 * The confirmed-result path: persist the agreed result, clear the table's
 * pending submissions, emit the board-confirmed and board-updated events, and
 * push recomputed leaderboard / traveller snapshots (occupancy-gated inside the
 * broadcaster). Split out of the handler so the handler body reads as the
 * submit → reconcile → verdict flow its comments describe.
 */
async function confirmAndBroadcast(
  io: Server,
  db: Db,
  log: Logger,
  args: {
    gameId: string;
    section: string;
    roundNumber: number;
    tableNumber: number;
    boardNumber: number;
    result: BoardOutcome;
    lead: Card | null;
  },
) {
  const {
    gameId,
    section,
    roundNumber,
    tableNumber,
    boardNumber,
    result,
    lead,
  } = args;

  const written = await confirmBoardResult(
    db,
    { section, roundNumber, tableNumber, boardNumber },
    result,
    lead,
  );
  if (!written) {
    // The director ruled on the board while the players were entering it.
    // The ruling stands: drop the entries and move both sides on.
    log.warn(
      { gameId, section, roundNumber, tableNumber, boardNumber },
      "Agreed result not recorded: the board was ruled on meanwhile",
    );
    await deleteBoardSubmissions(gameId, section, tableNumber, roundNumber);
    io.to(Rooms.game(gameId)).emit(SocketEvents.SCHEDULE_CHANGED, { gameId });
    return;
  }

  io.to(Rooms.game(gameId)).emit(SocketEvents.BOARD_CONFIRMED, {
    gameId,
    section,
    roundNumber,
    tableNumber,
    boardNumber,
    result,
  });

  await deleteBoardSubmissions(gameId, section, tableNumber, roundNumber);

  io.to(Rooms.game(gameId)).emit(SocketEvents.BOARD_RESULT_UPDATED, {
    gameId,
    roundNumber,
    tableNumber,
    boardNumber,
  });

  await broadcastResultsChanged(io, gameId, boardNumber);
}
