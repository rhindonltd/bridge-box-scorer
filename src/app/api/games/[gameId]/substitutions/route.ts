import { z } from "zod";

import { withDirectorEditRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { respondToActionError } from "@/lib/api/client-error";
import { setSubstitutionOptions } from "@/db/games/actions/set-substitution-options";
import { broadcastParticipants } from "@/socket/broadcast/participant-broadcast";
import { broadcastLeaderboardChanged } from "@/socket/handlers/results/broadcast-results";
import { getIO } from "@/socket/websocket";
import { isTeamsGame } from "@/db/game-index/queries/is-teams-game";
import { failure } from "@/lib/api/failure";

const patchSchema = z.object({
  seat: z.string().min(1),
  /** Whether the seat scores as two separate lines (true) or one merged line. */
  split: z.boolean(),
  /** Per-occupant eligibility for the local ranking. */
  eligibility: z
    .array(z.object({ id: z.number().int(), eligible: z.boolean() }))
    .min(1),
  /**
   * The main pair's occupancy id — whose name + EBU record represents the one
   * merged line (split = false only; ignored when split = true). Optional.
   */
  mainOccupancyId: z.number().int().optional(),
});

/**
 * PATCH /api/games/[gameId]/substitutions — set a substituted seat's options:
 * "Split by board?" (per seat) and "Eligible for local ranking?" (per
 * occupant). Director-only. Writes `split` on both occupancies + each
 * occupant's `standing`, then re-broadcasts the participant list + a fresh
 * leaderboard snapshot (the choices change the ranking and the stitched names).
 * Rejected (400) for a teams event.
 */
export const PATCH = withDirectorEditRoute(
  async ({ db: _db, gameId, body }) => {
    try {
      // Split / eligibility are pairs-only concepts: a team's score is never
      // affected by which pair sat a seat, so there is nothing to configure.
      if (await isTeamsGame(gameId)) {
        return failure("Substitution options do not apply to a teams event.");
      }

      const updated = await setSubstitutionOptions(gameId, body.seat, {
        split: body.split,
        eligibility: body.eligibility,
        mainOccupancyId: body.mainOccupancyId,
      });

      if (!updated) {
        return failure("No pair is seated there.", 404);
      }

      const io = getIO();
      if (io) {
        await broadcastParticipants(gameId, io);
        await broadcastLeaderboardChanged(io, gameId);
      }

      return success({});
    } catch (err) {
      return respondToActionError(
        err,
        `Failed to set substitution options for game ${gameId}:`,
      );
    }
  },
  { bodySchema: patchSchema },
);
