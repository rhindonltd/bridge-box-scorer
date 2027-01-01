import { withGameRoute } from "@/lib/api/game-route";
import { successWithETag } from "@/lib/api/etag";
import { failure } from "@/lib/api/failure";
import { validatePlayerToken } from "@/services/security/validate-player-token";
import { buildPairScorecard } from "@/services/results/scorecard-service";

/**
 * GET /api/games/[gameId]/scorecard/[seat] — the personal scorecard of the pair
 * holding `seat`: every board it has played, with its figure and, for Swiss
 * Pairs, its Victory Points per round.
 *
 * Only that pair may read it: the seat's own secret goes in the
 * `x-player-token` header. Another pair's token, a director's token and no
 * token at all get 401. (Every board's result is on the travellers, but the
 * scorecard is built from the pair's own seat and is shown only to them.)
 *
 * 404 when there is no scorecard to show: a teams game, or a seat with no
 * schedule.
 */
export const GET = withGameRoute(async ({ req, db, gameId, seat }) => {
  const token = req.headers.get("x-player-token");
  if (!seat || !(await validatePlayerToken(gameId, seat, token))) {
    return failure("Unauthorized", 401);
  }
  const scorecard = await buildPairScorecard(db, gameId, seat);
  if (!scorecard) return failure("Scorecard not found", 404);
  return successWithETag(req, scorecard);
});
