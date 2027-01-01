import { withGameRoute } from "@/lib/api/game-route";
import { successWithETag } from "@/lib/api/etag";
import { buildLeaderboards } from "@/services/results/leaderboard-service";

/**
 * GET /api/games/[gameId]/leaderboard — the standings: `{ leaderboard,
 * sections }`, the combined ranking (null when sections are ranked apart) and
 * one ranking per section. Public: the Room Display shows it to the whole
 * room. Players' EBU numbers are never sent (see `success`).
 *
 * A game whose results cannot be scored answers 500, not an empty ranking, so
 * a screen can tell "no standings yet" from "the server failed".
 */
export const GET = withGameRoute(async ({ req, db, gameId }) => {
  return successWithETag(req, await buildLeaderboards(db, gameId));
});
