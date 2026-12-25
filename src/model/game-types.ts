/**
 * The enumerated values stored on a game and its rows. They live in the shared
 * kernel so that pure code (rulings, scoring, swiss, the movement catalog) can
 * use them without importing the database layer; the Drizzle schemas import
 * the value lists from here for their column enums.
 */

/** Pairs or teams family. */
export const GameTypes = ["PAIRS", "TEAMS"] as const;
export type GameType = (typeof GameTypes)[number];

/**
 * A game's structural format, orthogonal to its {@link GameType}. Together
 * they give the four event types a director picks from:
 *
 *   gameType × gameFormat
 *   ---------------------
 *   PAIRS × STANDARD  → Pairs
 *   PAIRS × SWISS     → Swiss Pairs
 *   TEAMS × STANDARD  → Teams
 *   TEAMS × SWISS     → Swiss Teams
 *
 * - STANDARD: a fixed, fully-known movement chosen from the recommendations.
 * - SWISS: drawn round by round from the current standings.
 *
 * Stored in the game's `event_format` column.
 */
export const GameFormats = ["STANDARD", "SWISS"] as const;
export type GameFormat = (typeof GameFormats)[number];

/** How a game is scored. Pairs use MP / XIMP; teams use IMP / IMP_VP / BAM / PAB. */
export const ScoringTypes = [
  "MP",
  "IMP",
  "IMP_VP",
  "XIMP",
  "BAM",
  "PAB",
] as const;
export type ScoringType = (typeof ScoringTypes)[number];

/**
 * The scoring types each game type may use. IMP, IMP→VP, BAM and
 * Point-a-Board compare a team's two tables, so they are for teams only;
 * pairs are scored by matchpoints or cross-IMPs. Scoring throws on a pairs
 * game with a teams scoring type, so every way into a game checks this.
 */
const SCORING_TYPES_FOR: Readonly<Record<GameType, readonly ScoringType[]>> = {
  PAIRS: ["MP", "XIMP"],
  TEAMS: ["IMP", "IMP_VP", "BAM", "PAB"],
};

/** Whether `scoringType` is one a `gameType` game may use. */
export function isScoringTypeFor(
  gameType: GameType,
  scoringType: ScoringType,
): boolean {
  return SCORING_TYPES_FOR[gameType].includes(scoringType);
}

/**
 * The scoring a new game gets when none is chosen, as the create form
 * defaults: matchpoints for pairs, IMPs converted to VPs for Swiss Teams, and
 * IMPs for other teams games.
 */
export function defaultScoringTypeFor(
  gameType: GameType,
  eventFormat: GameFormat = "STANDARD",
): ScoringType {
  if (gameType === "PAIRS") return "MP";
  return eventFormat === "SWISS" ? "IMP_VP" : "IMP";
}

/** The EBU tournament level a game is reported at. */
export const TournamentLevels = [
  "NORMAL_CLUB",
  "NO_POINTS_CLUB",
  "POINTS_ONLY_CLUB",
  "DISTRICT_LEAGUE",
  "COUNTY_BLACK",
  "COUNTY_BLUE",
  "MAJOR_COUNTY",
  "NATIONAL_HEAT",
] as const;
export type TournamentLevel = (typeof TournamentLevels)[number];

/**
 * The lifecycle of one board played at one table in one round (the `boards`
 * table's `status`).
 */
export const BoardStatuses = [
  "NOT_PLAYED",
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "OVERRIDDEN",
  "CANCELLED",
  "REMOVED_TEAMS",
  "SIT_OUT",
  "HALF_AVERAGE",
  "ABSENT",
] as const;
export type BoardStatus = (typeof BoardStatuses)[number];

/**
 * Board statuses still waiting for the players' result. A null status counts
 * too (a row written before statuses were stamped).
 */
const AWAITING_PLAYERS: ReadonlySet<string | null> = new Set([
  null,
  "NOT_PLAYED",
  "PENDING_CONFIRMATION",
]);

/**
 * Whether the players may still enter a result on this board: it is not
 * confirmed, it carries no director ruling, and it is not a board the pair
 * never plays (a sit-out, a half average or an absence).
 */
export function isAwaitingPlayers(board: {
  status: string | null;
  directorOverrideResult: unknown;
}): boolean {
  return (
    AWAITING_PLAYERS.has(board.status) && board.directorOverrideResult == null
  );
}

/** The statuses `isAwaitingPlayers` accepts, for a database filter. */
export const AWAITING_PLAYERS_STATUSES = [
  "NOT_PLAYED",
  "PENDING_CONFIRMATION",
] as const;

/**
 * What kind of encounter a match row represents (the `matches` table's
 * `kind`):
 *   - PAIRS       an ordinary pairs head-to-head at one table
 *   - TEAMS       a teams two-room encounter
 *   - TRIPLE      one comparison of a three-way (teams)
 *   - HALF_MATCH  a Swiss Pairs "2 half matches" comparison
 *   - BYE         a sit-out (one participant, no opponent)
 */
export const MatchKinds = [
  "PAIRS",
  "TEAMS",
  "TRIPLE",
  "HALF_MATCH",
  "BYE",
] as const;
export type MatchKind = (typeof MatchKinds)[number];
