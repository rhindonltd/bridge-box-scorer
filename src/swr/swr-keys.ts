import type { SelectedMovement } from "@/model/selected-movement";
export const swrKeys = {
  pairs: (gameId: string) => `/api/games/${gameId}/participants`,

  expectedLateSeats: (gameId: string) =>
    `/api/games/${gameId}/expected-late-seats`,

  joinableGames: () => "/api/games/joinable",
  finalisedGames: () => "/api/games/finalised",
  notStartedGames: () => "/api/games/not-started",

  game: (gameId: string) => `/api/games/${gameId}`,

  startCheck: (gameId: string) => `/api/games/${gameId}/start-check`,
  finaliseCheck: (gameId: string) => `/api/games/${gameId}/finalise-check`,
  swissDrawStatus: (gameId: string) => `/api/games/${gameId}/swiss-draw-status`,

  sections: (gameId: string) => `/api/games/${gameId}/sections`,

  movementDetail: (movementId: number) => `/api/movements/detail/${movementId}`,
  teamsMovements: (tables: number) => `/api/movements/teams/${tables}`,
  teamsMovementDetail: (movementId: number) =>
    `/api/movements/teams/detail/${movementId}`,

  playState: (gameId: string, seat: string) =>
    `/api/games/${gameId}/play-state/${seat}`,

  boards: (gameId: string) => `/api/games/${gameId}/boards`,
  /**
   * A board's hands. A pair names its seat, which the server checks against the
   * pair's token; the director passes none.
   */
  boardDeal: (gameId: string, boardNumber: number, seat: string | null) =>
    `/api/games/${gameId}/boards/${boardNumber}/deal${seatQuery(seat, "?")}`,
  /** The standings (public: the Room Display shows them). */
  leaderboard: (gameId: string) => `/api/games/${gameId}/leaderboard`,
  /** One board's traveller, for the director or a seated pair (`seat`). */
  traveller: (gameId: string, boardNumber: number, seat: string | null) =>
    `/api/games/${gameId}/boards/${boardNumber}/traveller${seatQuery(seat, "?")}`,
  /** A pair's own scorecard (sent with that seat's token). */
  scorecard: (gameId: string, seat: string) =>
    `/api/games/${gameId}/scorecard/${encodeURIComponent(seat)}`,
  /** Several boards' traveller lines at once, for the team results summary. */
  roundResults: (
    gameId: string,
    boardNumbers: readonly number[],
    seat: string | null,
  ) =>
    `/api/games/${gameId}/round-results?boards=${boardNumbers.join(",")}${seatQuery(seat, "&")}`,

  resultsSummary: (gameId: string) => `/api/games/${gameId}/results-summary`,

  /** Design §11: the director's Pairs roster. */
  roster: (gameId: string) => `/api/games/${gameId}/pairs`,
  /** The director's Teams roster (Teams and Swiss Teams). */
  teamsRoster: (gameId: string) => `/api/games/${gameId}/teams`,

  club: () => "/api/system/club",

  bridgewebs: () => "/api/system/bridgewebs",

  ebu: () => "/api/system/ebu",

  cloudSync: () => "/api/system/cloud-sync",

  cloudSyncStatus: () => "/api/system/cloud-sync/status",

  bridgewebsEvents: (date: string) =>
    `/api/games/bridgewebs/events?date=${encodeURIComponent(date)}`,

  playerSearch: (query: string) =>
    `/api/players/search?q=${encodeURIComponent(query)}`,

  network: () => "/api/system/network",

  wifiScan: () => "/api/system/wifi/scan",

  wifiDiagnostics: () => "/api/system/wifi/diagnostics",

  adminKeyValidate: () => "/api/system/admin-key/validate",

  directorValidate: (gameId: string) =>
    `/api/games/${gameId}/director/validate`,
};

/**
 * The detail endpoint of a section's stored movement (a pairs library spec or
 * a teams library movement), or null for a generated or Swiss movement, which
 * needs no fetch.
 */
export function storedMovementDetailKey(
  selected: SelectedMovement | null,
): string | null {
  if (selected?.source === "SPEC") {
    return swrKeys.movementDetail(selected.specId);
  }
  if (selected?.source === "TEAMS_SPEC") {
    return swrKeys.teamsMovementDetail(selected.specId);
  }
  return null;
}

/** `?seat=A1NS` (or `&seat=…`), or nothing when there is no seat. */
function seatQuery(seat: string | null, join: "?" | "&"): string {
  return seat ? `${join}seat=${encodeURIComponent(seat)}` : "";
}
