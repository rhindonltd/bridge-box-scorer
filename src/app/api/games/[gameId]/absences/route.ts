import { z } from "zod";
import { withDirectorEditRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { respondToActionError } from "@/lib/api/client-error";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { setAbsenceTreatment } from "@/db/games/actions/set-absence-treatment";
import { notifyGameChanged } from "@/socket/broadcast/game-changed";
import { failure } from "@/lib/api/failure";
import { usesPairsAbsenceRules } from "@/model/event-format";

/** Late arrivals / withdrawals apply to board-pooled PAIRS events (design §11). */
async function isPairsAbsenceGame(gameId: string): Promise<boolean> {
  const game = await findGameById(gameId);
  return !!game && usesPairsAbsenceRules(game);
}

const patchSchema = z.object({
  seat: z.string().min(1),
  treatment: z.enum(["AVERAGE", "REMOVED"]),
});

/**
 * PATCH /api/games/[gameId]/absences — set how a late / withdrawn pair's
 * missed boards score: AVERAGE (AVE−/AVE+) or REMOVED. Director-only. Pushes a
 * fresh leaderboard (the choice changes the standings).
 */
export const PATCH = withDirectorEditRoute(
  async ({ gameId, body }) => {
    try {
      if (!(await isPairsAbsenceGame(gameId))) {
        return failure("This doesn't apply to this event.");
      }
      const updated = await setAbsenceTreatment(
        gameId,
        body.seat,
        body.treatment,
      );
      if (!updated) {
        return failure("That seat has no late arrival or withdrawal.", 404);
      }
      notifyGameChanged(gameId, ["results"]);
      return success({});
    } catch (err) {
      return respondToActionError(
        err,
        `Failed to set the absence treatment for game ${gameId}:`,
      );
    }
  },
  { bodySchema: patchSchema },
);
