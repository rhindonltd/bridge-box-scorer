import { z } from "zod";
import { withGameRoute } from "@/lib/api/game-route";
import { successWithETag } from "@/lib/api/etag";
import { failure } from "@/lib/api/failure";
import { refuseNonParticipant } from "@/lib/api/participant-access";
import { getBoardInstances } from "@/services/results/traveller-service";

/** `?boards=3,4,5`: between 1 and 64 board numbers. */
const boardsSchema = z.array(z.coerce.number().int().positive()).min(1).max(64);

/**
 * GET /api/games/[gameId]/round-results?boards=3,4,5 — the traveller lines of
 * each listed board, for the end-of-round team results summary (a teams game).
 * Answers `{ boards: [{ boardNumber, instances }] }` in the order asked.
 *
 * For the people playing the game only, as for a single traveller: its director
 * (`x-director-token`) or a pair seated in it (`x-player-token` with `?seat=`).
 */
export const GET = withGameRoute(async ({ req, db, gameId }) => {
  const refused = await refuseNonParticipant(req, gameId);
  if (refused) return refused;

  const asked = new URL(req.url).searchParams.get("boards");
  const parsed = boardsSchema.safeParse(asked?.split(","));
  if (!parsed.success) return failure("Invalid request");

  const boards = await Promise.all(
    parsed.data.map(async (boardNumber) => ({
      boardNumber,
      instances: await getBoardInstances(db, boardNumber),
    })),
  );
  return successWithETag(req, { boards });
});
