import { checkFinalise } from "@/services/export/finalise-game-service";
import { withDirectorRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";

/**
 * GET /api/games/[gameId]/finalise-check — whether the game can be finalised
 * and, if not, what is outstanding. Read-only and open, like start-check.
 */
export const GET = withDirectorRoute(async ({ gameId, db }) => {
  return success(await checkFinalise(gameId, db));
});
