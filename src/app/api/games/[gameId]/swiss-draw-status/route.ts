import { withDirectorRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { readSwissDrawStatus } from "@/services/swiss/swiss-draw-status-service";
/**
 * GET /api/games/[gameId]/swiss-draw-status — whether each Swiss section's next
 * round can be drawn now (director-only). Director screens read it to prompt
 * for the next draw, and read it again when the game's results or setup change
 * (`game:changed`). A game with no Swiss section in play answers with no
 * statuses.
 */
export const GET = withDirectorRoute(async ({ db }) => {
  return success({ statuses: await readSwissDrawStatus(db) });
});
