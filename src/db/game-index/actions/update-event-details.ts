import "server-only";

import { getDb } from "@/db/game-index";
import { games, type BridgeGame } from "@/db/game-index/schema";
import { GameType, GameFormat, ScoringType } from "@/model/game-types";
import { eq } from "drizzle-orm";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { eventDay } from "@/model/event-date";

/** The event-detail fields a director may edit after creation. */
export interface EventDetailsUpdate {
  /** The day the game is played, "YYYY-MM-DD". */
  eventDate?: string;
  /** The BridgeWebs calendar event the game maps to; null clears it. */
  bridgewebsEventId?: string | null;
  eventName?: string;
  director?: string | null;
  gameType?: GameType;
  eventFormat?: GameFormat;
  scoringType?: ScoringType;
  leadCardRequired?: boolean;
  handEntryEnabled?: boolean;
}

/**
 * Whether `update` changes how the field is organised or scored: the game type
 * (pairs or teams), the format (standard or Swiss) or the scoring type. Such a
 * change can make a chosen movement invalid, and is refused once play starts.
 * A field sent with its current value is not a change.
 */
export function changesStructure(
  current: Pick<BridgeGame, "gameType" | "eventFormat" | "scoringType">,
  update: Pick<EventDetailsUpdate, "gameType" | "eventFormat" | "scoringType">,
): boolean {
  return (
    (update.gameType !== undefined && update.gameType !== current.gameType) ||
    (update.eventFormat !== undefined &&
      update.eventFormat !== current.eventFormat) ||
    (update.scoringType !== undefined &&
      update.scoringType !== current.scoringType)
  );
}

/**
 * Update a game's core event details (name, director, event type, scoring, and
 * the per-game toggles) after creation, so a director can review and adjust
 * what they set on the create form.
 *
 * Changing the STRUCTURE — the game type (pairs vs teams) or the format
 * (standard vs Swiss) or the scoring type — can invalidate a movement already
 * chosen for the game (e.g. switching Pairs↔Teams, or to a Swiss draw). When
 * any structural field actually changes, the selected movement is cleared so
 * the director re-picks one that fits; the name/director/toggles never touch
 * it. The PATCH route refuses a structural change once the game has started.
 *
 * Moving the event date to another day drops the BridgeWebs event: it was
 * picked from the old day's calendar, so unless the update names a new one the
 * game is left with none.
 *
 * Returns whether the structure changed, so the caller can also clear each
 * section's movement (stored in the game's own database), and whether the date
 * changed, so the caller can refresh the Join list (which shows today's games).
 */
export async function updateEventDetails(
  gameId: string,
  update: EventDetailsUpdate,
): Promise<{ structuralChange: boolean; dateChanged: boolean }> {
  const db = getDb();
  const current = await findGameById(gameId);
  const structuralChange = current != null && changesStructure(current, update);

  const dateChanged =
    update.eventDate !== undefined &&
    current != null &&
    update.eventDate !== eventDay(current.eventDate);
  await db
    .update(games)
    .set({
      ...(update.eventDate !== undefined
        ? { eventDate: update.eventDate }
        : {}),
      // A named event wins; otherwise a new day clears the old day's event.
      ...(update.bridgewebsEventId !== undefined
        ? { bridgewebsEventId: update.bridgewebsEventId }
        : dateChanged
          ? { bridgewebsEventId: null }
          : {}),
      ...(update.eventName !== undefined
        ? { eventName: update.eventName }
        : {}),
      ...(update.director !== undefined ? { director: update.director } : {}),
      ...(update.gameType !== undefined ? { gameType: update.gameType } : {}),
      ...(update.eventFormat !== undefined
        ? { eventFormat: update.eventFormat }
        : {}),
      ...(update.scoringType !== undefined
        ? { scoringType: update.scoringType }
        : {}),
      ...(update.leadCardRequired !== undefined
        ? { leadCardRequired: update.leadCardRequired }
        : {}),
      ...(update.handEntryEnabled !== undefined
        ? { handEntryEnabled: update.handEntryEnabled }
        : {}),
      // Clear a now-possibly-invalid movement when the structure changed.
      ...(structuralChange ? { selectedMovement: null } : {}),
    })
    .where(eq(games.gameId, gameId));
  return { structuralChange, dateChanged };
}
