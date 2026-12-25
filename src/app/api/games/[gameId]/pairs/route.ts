import { z } from "zod";
import {
  withDirectorEditRoute,
  withDirectorRoute,
} from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { respondToActionError } from "@/lib/api/client-error";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { findGameRoster } from "@/db/games/queries/find-game-roster";
import { recordWithdrawal } from "@/db/games/actions/record-withdrawal";
import { resolvePlayState } from "@/services/resolve-play-state";
import type { PairSeat } from "@/model/participants";
import { getIO } from "@/socket/websocket";
import { Rooms } from "@/socket/rooms";
import { SocketEvents } from "@/socket/socket-events";
import { broadcastParticipants } from "@/socket/broadcast/participant-broadcast";
import { broadcastLeaderboardChanged } from "@/socket/handlers/results/broadcast-results";
import { failure } from "@/lib/api/failure";
import { usesPairsAbsenceRules } from "@/model/event-format";

/** The roster and these actions apply to board-pooled PAIRS events (design §11). */
async function isPairsGame(gameId: string): Promise<boolean> {
  const game = await findGameById(gameId);
  return !!game && usesPairsAbsenceRules(game);
}

/**
 * GET /api/games/[gameId]/pairs — director-only: the pairs roster: every seat with its status
 * (active / late / withdrawn / substituted / not arrived) and the detail each
 * row's actions need. Covers board-pooled Pairs and Swiss Pairs; empty for a
 * Teams game (which needs its own roster).
 */
export const GET = withDirectorRoute(async ({ db, gameId }) => {
  // The roster itself (status per seat) also applies to Swiss Pairs; only the
  // board-pooled withdraw / absence actions are limited to non-Swiss events.
  const game = await findGameById(gameId);
  if (game?.gameType !== "PAIRS") return success({ roster: [] });
  return success({ roster: await findGameRoster(db) });
});

const patchSchema = z.object({
  seat: z.string().min(1),
  action: z.literal("withdraw"),
});

/**
 * PATCH /api/games/[gameId]/pairs — director withdraws a pair from the round it
 * is on. Director-only. Rotates the seat's secret (its device token dies),
 * tells every device its schedule changed (so an opponent is moved on), and
 * refreshes the participant list and leaderboard.
 *
 * Reinstating is NOT a verb here: it hands a device a fresh token, so it goes
 * through the seat-transfer code flow — the director mints a REINSTATE code
 * (see `generateSeatTransferCode`) and the returning device claims it.
 */
export const PATCH = withDirectorEditRoute(
  async ({ db, gameId, body }) => {
    try {
      if (!(await isPairsGame(gameId))) {
        return failure("This doesn't apply to this event.");
      }
      const seat = body.seat as PairSeat;

      // The round the seat is on now decides which boards it won't play.
      const state = await resolvePlayState(db, gameId, seat);
      const phase = state?.phase;
      if (!state || !phase || !("roundIndex" in phase)) {
        return failure("There are no boards left for this pair to play.");
      }
      const fromRound = state.rounds[phase.roundIndex].roundNumber;
      const result = await recordWithdrawal(gameId, seat, fromRound);
      if (!result.ok) {
        return failure(result.error ?? "Could not withdraw this pair.");
      }

      const io = getIO();
      if (io) {
        io.to(Rooms.game(gameId)).emit(SocketEvents.SCHEDULE_CHANGED, {
          gameId,
        });
        const game = await findGameById(gameId);
        if (game)
          io.to(Rooms.game(gameId)).emit(SocketEvents.GAME_UPDATED, { game });
        await broadcastParticipants(gameId, io);
        await broadcastLeaderboardChanged(io, gameId);
      }
      return success({});
    } catch (err) {
      return respondToActionError(
        err,
        `Failed to update pair for game ${gameId}:`,
      );
    }
  },
  { bodySchema: patchSchema },
);
