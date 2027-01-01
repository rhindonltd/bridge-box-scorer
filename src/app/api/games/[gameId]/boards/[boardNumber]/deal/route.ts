import { withGameRoute } from "@/lib/api/game-route";
import { successWithETag } from "@/lib/api/etag";
import { failure } from "@/lib/api/failure";
import { identifyParticipant } from "@/lib/api/participant-access";
import { getDealHands } from "@/db/game/queries/get-deal";
import { hasPairPlayedBoard } from "@/services/play/deal-access";

/**
 * GET /api/games/[gameId]/boards/[boardNumber]/deal — the four hands of a
 * board, as `{ deal }` (`deal` is null when none has been entered).
 *
 * This is the only way a device gets a board's hands. Who may see them:
 *
 * - the game's director (`x-director-token`), for any board;
 * - a seated pair (`x-player-token` with `?seat=`), once it has played the board
 *   (a played result is recorded for the pair: see `hasPairPlayedBoard`).
 *   Before that the answer is 403, so a pair cannot look at a board it is
 *   still to play;
 * - nobody else: 401.
 *
 * Whether a board's hands may be shown to everyone once a session is over is a
 * separate decision. Today only the PBN download does that, and only after the
 * game is finalised.
 */
export const GET = withGameRoute(async ({ req, db, gameId, boardNumber }) => {
  const who = await identifyParticipant(req, gameId);
  if (!who) return failure("Unauthorized", 401);

  if (
    who.role === "pair" &&
    !(await hasPairPlayedBoard(db, boardNumber!, who.seat))
  ) {
    return failure(
      "A board's hands are shown once your pair has played it",
      403,
    );
  }
  return successWithETag(req, {
    deal: await getDealHands(db, boardNumber!),
  });
});
