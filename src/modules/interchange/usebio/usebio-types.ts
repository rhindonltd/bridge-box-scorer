import type { BoardOutcome } from "@/model/score";
import type { Card } from "@/model/common";
import type { ScoringType, TournamentLevel } from "@/model/game-types";

/**
 * The input to the USEBIO 1.2 writer ({@link import("./generate-usebio")}):
 * everything a results file holds, already scored and ranked by the caller.
 */

export type UsebioClub = {
  name: string;
  clubNumber: string;
};

export type UsebioPlayer = {
  firstName: string;
  lastName: string;
  nationalId: string | null;
};

export type UsebioPair = {
  pairNumber: string;
  direction: "N" | "E";
  /**
   * The section this pair belongs to (e.g. "A", "B"). Optional: when absent the
   * pair is placed in the event's single default section (`sectionName`).
   */
  section?: string;
  player1: UsebioPlayer;
  player2: UsebioPlayer;
};

export type UsebioBoardResult = {
  table: number;
  board: number;
  round: number;
  nsPairNumber: string;
  ewPairNumber: string;
  outcome: BoardOutcome;
  lead: Card | null;
  /**
   * The section this result was played in (e.g. "A", "B"). Optional: when
   * absent the result belongs to the event's single default section
   * (`sectionName`). Scoring/ranking are computed within a section, so the same
   * board number played in different sections is scored independently.
   */
  section?: string;
  /**
   * The contract score from North/South's side (SCORE), worked out by the
   * caller. Null is written as 0; a director-assigned line always shows 0.
   */
  score: number | null;
  /**
   * The line's matchpoints (MP) or IMPs (Cross-IMP) for each side, as scored by
   * the caller. Absent for a line that was not scored (a board not played).
   */
  lineScore?: { ns: number; ew: number };
};

/** One pair's placing within its section's ranking, worked out by the caller. */
export type UsebioPairPlacing = {
  section: string;
  /** The pair's number as written in the file (section-local). */
  pairNumber: string;
  /** Matchpoints: the percentage to two decimals, written to PERCENTAGE. */
  percentage?: string;
  /** Cross-IMP: average cross-IMPs per board, written to AVERAGE_SCORE. */
  averageScore?: string;
  /** Place in the ranking (within its direction for a two-winner event). */
  place: number;
};

/**
 * The MP/Butler/XIMP pairs event: the original flat "boards with per-line
 * scores + percentage ranking" shape. `kind` is optional and defaults to
 * "MP_PAIRS" so existing callers need no change.
 */
export type UsebioPairsData = {
  kind?: "MP_PAIRS";
  club: UsebioClub;
  eventName: string;
  eventDate: string;
  /**
   * The EBU tournament level, resolved to the three USEBIO EVENT masterpoint/
   * charge fields on export. Optional: when absent the default level
   * (NORMAL_CLUB) is used.
   */
  tournamentLevel?: TournamentLevel;
  scoringType: ScoringType;
  /**
   * The default section id, used for pairs/results that carry no `section` and
   * as the single SECTION for a one-section event.
   */
  sectionName: string;
  /**
   * The ordered list of section ids to emit, one `<SECTION>` each. Optional:
   * when absent (or empty) the export falls back to a single section using
   * `sectionName`, preserving the original single-section behaviour.
   */
  sections?: string[];
  boards: number;
  pairs: UsebioPair[];
  boardResults: UsebioBoardResult[];
  /**
   * Each placed pair's percentage and place, per section. A pair that is not
   * listed (without standing, or no scored board) is written with no
   * PERCENTAGE or PLACE.
   */
  placings: UsebioPairPlacing[];
  /**
   * 1 for one ranking across the field; 2 for a two-winner event (North/South
   * and East/West ranked separately). Defaults to 1.
   */
  winnerType?: 1 | 2;
};

/**
 * The data the USEBIO builder renders. A discriminated union on `kind`:
 * - MP_PAIRS (default): the pairs board-scored event (unchanged behaviour).
 * - SWISS_PAIRS: a Swiss Pairs event (matches per round, VP scored).
 * - SWISS_TEAMS: a Swiss Teams event (team matches per round, VP scored).
 */
export type UsebioGameData =
  | UsebioPairsData
  | UsebioSwissPairsData
  | UsebioSwissTeamsData
  | UsebioBoardComparisonTeamsData;

/* ---- Swiss Pairs ---- */

/** One board's traveller line within a Swiss Pairs match. */
type UsebioSwissBoard = {
  boardNumber: number;
  contract: string;
  playedBy: string;
  lead: string;
  tricks: string;
  score: string;
};

/** One Swiss Pairs match: a round's head-to-head between two pairs. */
export type UsebioSwissPairsMatch = {
  /** The SECTION this match is written under (see `sections`). */
  section?: string;
  round: number;
  nsPairNumber: string;
  ewPairNumber: string;
  /** Match victory points (integer) for each side. */
  nsScore: number;
  ewScore: number;
  boards: UsebioSwissBoard[];
};

/** One entry in a Swiss (VP) ranking. */
export type UsebioVpRankEntry = {
  /** Pair or team number. */
  number: string;
  sectionId: string;
  totalVP: number;
  place: number;
};

export type UsebioSwissPairsData = {
  kind: "SWISS_PAIRS";
  /**
   * The SECTIONs to write, in order. Each pair, team and match is written under
   * the section it names (`section` / `sectionId`). Absent: everything goes in
   * one SECTION named `sectionName`.
   */
  sections?: string[];
  club: UsebioClub;
  eventName: string;
  eventDate: string;
  /** EBU tournament level → USEBIO masterpoint/charge EVENT fields. */
  tournamentLevel?: TournamentLevel;
  sectionName: string;
  boards: number;
  pairs: UsebioPair[];
  matches: UsebioSwissPairsMatch[];
  ranking: UsebioVpRankEntry[];
};

/* ---- Swiss Teams ---- */

/**
 * One partnership within a team. A team normally fields two (its home NS pair
 * and its travelling EW pair); a mid-game substitution (EBU §2.4.7) adds a
 * further pair. The format itself does not cap the count; the limit of three
 * pairs (six distinct players) is the EBU rule for a teams-of-four event,
 * enforced when the handover is recorded (`MAX_PAIRS_PER_TEAM` in the
 * rulings module), not here. The `pairNumber` is an opaque identifier: USEBIO
 * only requires that each traveller line's NS_PAIR_NUMBER / EW_PAIR_NUMBER
 * matches a declared PAIR_NUMBER. We use the app's own pair id — the seat
 * ("1NS"), or the seat plus occupancy id for a substitute ("1NS#7") — the same
 * as the pairs export.
 */
export type UsebioTeamPair = {
  pairNumber: string;
  player1: UsebioPlayer;
  player2: UsebioPlayer;
};

/**
 * A team in the teams roster: a number, a name, and its partnerships (two, or
 * three once a substitute pair has come in).
 */
export type UsebioTeam = {
  teamNumber: string;
  teamName: string;
  sectionId: string;
  pairs: UsebioTeamPair[];
};

/** One board within a Swiss Teams match (both rooms), with the net IMPs. */
type UsebioTeamBoard = {
  boardNumber: number;
  /** Net IMPs from the primary TEAM's perspective (may be negative). */
  imps: number;
  travellerLines: UsebioTeamTravellerLine[];
};

/** A traveller line for a Swiss Teams board, tagged with the room direction. */
export type UsebioTeamTravellerLine = {
  /** Which direction the primary team sat at this table ("NS"/"EW"). */
  direction: string;
  /**
   * The partnership that sat NS / EW at this table for this board, as a
   * {@link UsebioTeamPair.pairNumber}. Lets the file say WHICH of a team's
   * partnerships played the board (it matters once a substitute pair has come
   * in). Optional: omitted when a seat could not be resolved.
   */
  nsPairNumber?: string;
  ewPairNumber?: string;
  contract: string;
  playedBy: string;
  lead: string;
  tricks: string;
  score: string;
};

/** One Swiss Teams match: a round's team-vs-team encounter. */
export type UsebioSwissTeamsMatch = {
  /** The SECTION this match is written under (see `sections`). */
  section?: string;
  round: number;
  team: string;
  opposingTeam: string;
  startBoard: number;
  endBoard: number;
  /** Match victory points (integer) for each team. */
  teamScore: number;
  opposingTeamScore: number;
  boards: UsebioTeamBoard[];
};

export type UsebioSwissTeamsData = {
  kind: "SWISS_TEAMS";
  /**
   * The SECTIONs to write, in order. Each pair, team and match is written under
   * the section it names (`section` / `sectionId`). Absent: everything goes in
   * one SECTION named `sectionName`.
   */
  sections?: string[];
  club: UsebioClub;
  eventName: string;
  eventDate: string;
  /** EBU tournament level → USEBIO masterpoint/charge EVENT fields. */
  tournamentLevel?: TournamentLevel;
  sectionName: string;
  boards: number;
  teams: UsebioTeam[];
  matches: UsebioSwissTeamsMatch[];
  ranking: UsebioVpRankEntry[];
  /**
   * The USEBIO MATCH_SCORING_METHOD for the file. "VPS" for Swiss Teams (each
   * match scored to Victory Points); "IMPS" for aggregate-IMP teams (each match
   * scored by its net IMP margin, ranked on total IMPs). Defaults to "VPS" so
   * existing Swiss Teams callers are unaffected. When "IMPS", the numbers in
   * `matches[].teamScore` and `ranking[].totalVP` are IMPs, not VP.
   */
  matchScoringMethod?: "VPS" | "IMPS";
};

/* ---- Board-a-Match Teams ---- */

/**
 * The USEBIO scoring tag for a board-comparison teams file: "BAM" for
 * Board-a-Match (points 0/0.5/1) or "PAB" for Point-a-Board (points 0/1/2).
 */
type UsebioBoardComparisonScoring = "BAM" | "PAB";

/**
 * One board within a board-comparison team match (both rooms), with the board's
 * points for each side. Points are already on the file's scale (the assembler
 * applies BAM 0/0.5/1 or PAB 0/1/2). No cross-IMP points are emitted.
 */
type UsebioBoardComparisonBoard = {
  boardNumber: number;
  /** Points for the primary team on this board, on the file's scale. */
  teamPoints: number;
  /** Points for the opposing team on this board, on the file's scale. */
  opposingTeamPoints: number;
  travellerLines: UsebioTeamTravellerLine[];
};

/** One board-comparison team match: a round's team-vs-team encounter. */
export type UsebioBoardComparisonMatch = {
  /** The SECTION this match is written under (see `sections`). */
  section?: string;
  round: number;
  team: string;
  opposingTeam: string;
  startBoard: number;
  endBoard: number;
  /** Total points won by each team across the match's comparable boards. */
  teamScore: number;
  opposingTeamScore: number;
  boards: UsebioBoardComparisonBoard[];
};

/** One team's placing in the board-comparison ranking (by total points won). */
export type UsebioBoardComparisonRankEntry = {
  number: string;
  sectionId: string;
  /** Total points won across the event, on the file's scale. */
  totalWon: number;
  place: number;
};

export type UsebioBoardComparisonTeamsData = {
  kind: "BOARD_COMPARISON_TEAMS";
  /**
   * The SECTIONs to write, in order. Each pair, team and match is written under
   * the section it names (`section` / `sectionId`). Absent: everything goes in
   * one SECTION named `sectionName`.
   */
  sections?: string[];
  /** Which scale/tag the file uses (BAM 0/0.5/1, PAB 0/1/2). */
  scoring: UsebioBoardComparisonScoring;
  club: UsebioClub;
  eventName: string;
  eventDate: string;
  /** EBU tournament level → USEBIO masterpoint/charge EVENT fields. */
  tournamentLevel?: TournamentLevel;
  sectionName: string;
  boards: number;
  teams: UsebioTeam[];
  matches: UsebioBoardComparisonMatch[];
  ranking: UsebioBoardComparisonRankEntry[];
};
