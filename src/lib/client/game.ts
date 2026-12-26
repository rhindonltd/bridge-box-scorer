import type { BridgeGame, NewBridgeGame } from "@/db/game-index/schema";
import { GameType, GameFormat, ScoringType } from "@/model/game-types";
import { setDirectorToken } from "@/lib/client/director-token";
import { apiRequest } from "@/lib/client/api-request";

/**
 * Create a game over HTTP. The creator becomes the game's director; the
 * returned token is stored locally so subsequent director-only calls
 * authenticate. Throws with the server's error message on failure.
 */
export async function createGame(game: NewBridgeGame): Promise<BridgeGame> {
  const { game: created, directorToken } = await apiRequest<{
    game: BridgeGame;
    directorToken: string;
  }>("/api/games", {
    method: "POST",
    body: game,
    errorMessage: "Failed to create game",
  });

  // Store the director token in localStorage keyed by gameId.
  setDirectorToken(created.gameId, directorToken);

  return created;
}

export async function startGame(gameId: string): Promise<void> {
  await apiRequest(`/api/games/${gameId}/start`, {
    method: "POST",
    asDirectorOf: gameId,
    errorMessage: "Failed to start game",
  });
}

/**
 * Finalise a game (director-only). The server re-checks that every result is in
 * and throws with its message when not. A finalised game is read-only.
 */
export async function finaliseGame(gameId: string): Promise<void> {
  await apiRequest(`/api/games/${gameId}/finalise`, {
    method: "POST",
    asDirectorOf: gameId,
    errorMessage: "Failed to finalise game",
  });
}

/**
 * Save the EBU tournament level used for the game's USEBIO file (director-only;
 * still allowed once the game is finalised). Throws with the server's message.
 */
export async function saveTournamentLevel(
  gameId: string,
  tournamentLevel: string,
): Promise<void> {
  await apiRequest(`/api/games/${gameId}/tournament-level`, {
    method: "PUT",
    body: { tournamentLevel },
    asDirectorOf: gameId,
    errorMessage: "Failed to save the tournament level",
  });
}

/** Reopen a finalised game so it can be changed again (director-only). */
export async function reopenGame(gameId: string): Promise<void> {
  await apiRequest(`/api/games/${gameId}/finalise`, {
    method: "DELETE",
    asDirectorOf: gameId,
    errorMessage: "Failed to reopen game",
  });
}

/**
 * Set whether a multi-section game also shows a combined overall ranking across
 * all sections (director-only). The fresh game row is broadcast to every
 * device, and any open leaderboard display gains/drops the combined view live.
 * Throws with the server's error message on failure.
 */
export async function updateCombinedRanking(
  gameId: string,
  combinedRanking: boolean,
): Promise<void> {
  await apiRequest(`/api/games/${gameId}`, {
    method: "PATCH",
    body: { combinedRanking },
    asDirectorOf: gameId,
    errorMessage: "Failed to update setting",
  });
}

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
 * Edit a game's core event details after creation (director-only): the event
 * name/director plus the create-form options (event type, scoring, and the
 * per-game toggles). A structural change (game type / format / scoring) clears
 * the selected movement server-side so the director re-picks one that fits. The
 * fresh game row is broadcast to every device. Throws with the server's error
 * message on failure.
 */
export async function updateEventDetails(
  gameId: string,
  update: EventDetailsUpdate,
): Promise<void> {
  await apiRequest(`/api/games/${gameId}`, {
    method: "PATCH",
    body: update,
    asDirectorOf: gameId,
    errorMessage: "Failed to update event details",
  });
}
