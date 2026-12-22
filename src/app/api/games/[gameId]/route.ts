import { z } from "zod";

import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { withGameRoute } from "@/lib/api/game-route";
import { withDirectorEditRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { respondToActionError } from "@/lib/api/client-error";
import { updateCombinedRanking } from "@/db/game-index/actions/update-combined-ranking";
import { updateEventDetails } from "@/db/game-index/actions/update-event-details";
import { clearSectionMovements } from "@/services/clear-section-movements";
import { broadcastSectionMovementChanged } from "@/socket/broadcast/section-broadcast";
import { GameTypes, GameFormats, ScoringTypes } from "@/model/game-types";
import { broadcastGameUpdated } from "@/socket/broadcast/game-broadcast";
import { broadcastJoinableGames } from "@/socket/broadcast/joinable-broadcast";
import { DATE_ONLY_PATTERN } from "@/model/event-date";
import { broadcastLeaderboardChanged } from "@/socket/handlers/results/broadcast-results";
import { getIO } from "@/socket/websocket";

export const GET = withGameRoute(async ({ gameId }) => {
  return success({ game: await findGameById(gameId) });
});

// The event-detail fields the director can edit after creation (the create
// form's step-2 options plus the name/director from step 1).
const EVENT_DETAIL_KEYS = [
  "eventDate",
  "bridgewebsEventId",
  "eventName",
  "director",
  "gameType",
  "eventFormat",
  "scoringType",
  "leadCardRequired",
  "handEntryEnabled",
] as const;

// A partial update: each field is optional, but at least one must be present so
// an empty PATCH is rejected rather than silently doing nothing.
const bodySchema = z
  .object({
    combinedRanking: z.boolean().optional(),
    // Event details — editable from the "Edit Event Details" setup screen.
    // Date-only, as every list and export reads it (not checked against today:
    // the appliance and the director's device may disagree about the date).
    eventDate: z.string().regex(DATE_ONLY_PATTERN).optional(),
    bridgewebsEventId: z.string().nullish(),
    eventName: z.string().min(1).optional(),
    director: z.string().nullish(),
    gameType: z.enum(GameTypes).optional(),
    eventFormat: z.enum(GameFormats).optional(),
    scoringType: z.enum(ScoringTypes).optional(),
    leadCardRequired: z.boolean().optional(),
    handEntryEnabled: z.boolean().optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), {
    message: "No settings to update",
  });

/**
 * PATCH /api/games/[gameId] — update one or more game-level settings:
 *  - `combinedRanking`: whether a multi-section event also shows a combined
 *    overall ranking. Changing it pushes a fresh leaderboard snapshot so any
 *    open display gains/drops the combined view live.
 *  - Event details (`eventDate`, `bridgewebsEventId`, `eventName`, `director`,
 *    `gameType`, `eventFormat`, `scoringType`, `leadCardRequired`,
 *    `handEntryEnabled`): the create-form options, editable from the setup
 *    screen's back arrow. A structural change (game type / format / scoring)
 *    clears the selected movement so the director re-picks one that fits. A
 *    new event date drops the BridgeWebs event unless the request names one,
 *    and refreshes the Join list.
 *
 * Director-only. Whichever fields are present are applied, then the fresh game
 * row is broadcast so every device's cached game updates.
 */
export const PATCH = withDirectorEditRoute(
  async ({ gameId, body }) => {
    try {
      if (body.combinedRanking !== undefined) {
        await updateCombinedRanking(gameId, body.combinedRanking);
      }

      const hasEventDetails = EVENT_DETAIL_KEYS.some(
        (k) => body[k] !== undefined,
      );
      if (hasEventDetails) {
        const { structuralChange, dateChanged } = await updateEventDetails(
          gameId,
          {
            eventDate: body.eventDate,
            bridgewebsEventId: body.bridgewebsEventId,
            eventName: body.eventName,
            director: body.director,
            gameType: body.gameType,
            eventFormat: body.eventFormat,
            scoringType: body.scoringType,
            leadCardRequired: body.leadCardRequired,
            handEntryEnabled: body.handEntryEnabled,
          },
        );
        // The Join list shows today's games, so a new date changes who sees
        // this one.
        if (dateChanged) await broadcastJoinableGames();
        // The movement each section chose may not fit the new event type or
        // scoring: clear them, resetting each section's timer as a movement
        // change does.
        if (structuralChange) {
          for (const { section, previous } of await clearSectionMovements(
            gameId,
          )) {
            await broadcastSectionMovementChanged(
              gameId,
              section,
              previous,
              null,
            );
          }
        }
      }

      await broadcastGameUpdated(gameId);

      // The combined-ranking change and any event-details change (scoring /
      // type can change how the field ranks) affect live standings.
      if (body.combinedRanking !== undefined || hasEventDetails) {
        const io = getIO();
        if (io) await broadcastLeaderboardChanged(io, gameId);
      }

      return success({});
    } catch (err) {
      return respondToActionError(
        err,
        `Failed to update settings for game ${gameId}:`,
      );
    }
  },
  { bodySchema },
);
