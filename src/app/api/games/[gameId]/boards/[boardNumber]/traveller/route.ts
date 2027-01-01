import { withGameRoute } from "@/lib/api/game-route";
import { successWithETag } from "@/lib/api/etag";
import { refuseNonParticipant } from "@/lib/api/participant-access";
import { buildTravellerPayload } from "@/socket/handlers/results/traveller-payload";

/**
 * GET /api/games/[gameId]/boards/[boardNumber]/traveller — one board's
 * traveller: every table's line for it (names, result, status) and, for a teams
 * game, the team-match framing.
 *
 * For the people playing the game only: its director (`x-director-token`) or a
 * pair seated in it (`x-player-token` with `?seat=`). It carries no hands; those
 * come from `.../deal`, which decides who may see them.
 *
 * (The payload builder still lives beside the socket broadcaster that pushes
 * the same data; it moves with the results code in the server restructure.)
 */
export const GET = withGameRoute(async ({ req, db, gameId, boardNumber }) => {
  const refused = await refuseNonParticipant(req, gameId);
  if (refused) return refused;
  return successWithETag(req, await buildTravellerPayload(db, boardNumber!));
});
