import { z } from "zod";
import { notifyGameChanged } from "@/socket/broadcast/game-changed";

import { withDirectorEditRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { respondToActionError } from "@/lib/api/client-error";
import { updateSectionTables } from "@/db/games/actions/update-section-tables";
import { findSections } from "@/db/games/queries/find-sections";
import { broadcastSections } from "@/socket/broadcast/section-broadcast";
import { syncGameTableCount } from "@/services/game-table-count";
import { failure } from "@/lib/api/failure";

const bodySchema = z.object({ tables: z.number().int().min(1) });

/**
 * PUT /api/games/[gameId]/sections/[section]/tables — set a section's table
 * count. The per-section shrink guard (rejecting a reduction below a seated
 * table) lives in `updateSectionTables` and surfaces as a 400.
 */
export const PUT = withDirectorEditRoute(
  async ({ gameId, db, section, body }) => {
    if (!section) {
      return failure("Invalid request");
    }

    const sections = await findSections(db);
    if (!sections.some((s) => s.section === section)) {
      return failure(`Section ${section} not found`, 404);
    }

    try {
      await updateSectionTables(gameId, section, body.tables);
      // The game lists show the game's table count from the game index.
      await syncGameTableCount(gameId);
      await broadcastSections(gameId);
      notifyGameChanged(gameId, ["results"]);
      return success({});
    } catch (err) {
      return respondToActionError(
        err,
        `Failed to update tables for section ${section} in game ${gameId}:`,
      );
    }
  },
  { bodySchema },
);
