import {
  scoreBoard,
  ScoredBoard,
} from "@/modules/scoring/traveller/score-traveller";
import { equaliseMpBoards } from "@/modules/scoring/traveller/pair/neuberg-across-boards";
import { applyBetterThanAverage } from "@/modules/scoring/traveller/pair/better-than-average";
import { applyBetterThanAverageXimpBoards } from "@/modules/scoring/traveller/pair/better-than-average-imp";
import { roundMpBoards } from "@/modules/scoring/traveller/pair/round-mp-boards";
import { MatchpointLine } from "@/modules/scoring/traveller/pair/mp";
import { XimpLine } from "@/modules/scoring/traveller/pair/x-imp";
import {
  getCombination,
  getOverallPlugin,
} from "@/modules/scoring/plugins/registry";
import { rank } from "@/modules/scoring/overall/rank";
import { applyRankingExclusion } from "@/modules/scoring/overall/exclude-ranking";
import { calculateSwissXimpVpOverall } from "@/modules/scoring/swiss/swiss-ximp-vp-overall";
import { calculateSwissMpVpOverall } from "@/modules/scoring/swiss/swiss-mp-vp-overall";
import { calculateTeamsVpOverall } from "@/modules/scoring/swiss/teams-vp-overall";
import { applyTeamWithdrawalRulings } from "@/modules/scoring/swiss/team-withdrawal";
import { calculateTeamsImpAggregateOverall } from "@/modules/scoring/swiss/teams-imp-aggregate-overall";
import {
  BoardComparisonScoring,
  calculateTeamsBoardComparisonOverall,
} from "@/modules/scoring/swiss/teams-board-comparison-overall";
import { PairTraveller } from "@/model/traveller";
import { outcomeToScore } from "@/modules/scoring/traveller/common";
import type { SwissPairsMatchDetail } from "@/modules/scoring/swiss/swiss-vp-overall";
import type { TeamMatchDetail } from "@/modules/scoring/swiss/match-detail";
import type {
  PairsMatchResult,
  RoomResult,
  ScoredLine,
  TeamMatchResult,
} from "@/model/event-detail";
import type { Card } from "@/model/common";
import { BoardOutcome } from "@/model/score";
import { OverallScore } from "@/model/leaderboard";
import {
  AssignedPair,
  AssignedTeam,
  parseSeat,
  sectionOf,
} from "@/model/participants";
import type { WithdrawalRecord } from "@/model/standings";
import type { MatchRow, ResultRow } from "@/model/result-row";
import type { RuledEvent } from "@/model/ruled-event";
import type { GameType, ScoringType } from "@/model/game-types";
import {
  boardsPerRoundOf,
  type SelectedMovement,
} from "@/model/selected-movement";
import {
  classifyEvent,
  isTwoWinnerPairs,
  type EventClassification,
  type SwissVpMode,
} from "@/model/event-format";

/**
 * Event scoring: turn an event's ruled rows into standings — the combined
 * (all sections pooled) ranking and one ranking per section. Pure; the core
 * reads the rows, applies the rulings (`@/modules/rulings`) and passes the
 * result here. See docs/design/modules.md §9.
 */

/**
 * Computed standings: the overall score plus the participants it ranks.
 * Participants are pairs for pair games and teams for team games; the pairing
 * with the overall score is enforced by {@link OverallScoreAndParticipant} at
 * the boundary this feeds.
 */
export interface Standings {
  type: OverallScore["type"];
  overallScore: OverallScore;
  participants: AssignedPair[] | AssignedTeam[];
  /**
   * For a two-winner pairs event (a standard Mitchell, where North/South and
   * East/West are separate fields), the same standings split into two
   * independent rankings — one per direction — each ranked within its own
   * field. Absent for one-winner and teams events, where `overallScore` /
   * `participants` are the single ranking. When present, `overallScore` /
   * `participants` still hold the pooled ranking (unused by the two-winner
   * display) so existing single-ranking consumers keep working.
   */
  directional?: {
    ns: { overallScore: OverallScore; participants: AssignedPair[] };
    ew: { overallScore: OverallScore; participants: AssignedPair[] };
  };
}

/**
 * Per-section standings, tagged with the section it belongs to.
 */
export interface SectionStandings extends Standings {
  section: string;
}

/**
 * Apply the §2.4.9 "without standing" ranking exclusion to a computed
 * leaderboard: drop the excluded participants from the overall ranking (and
 * from each directional sub-ranking) while leaving their results in the field.
 * A no-op when nothing is excluded. Applied at the entry points so the pure
 * compute functions stay exclusion-agnostic.
 */
function excludeFromLeaderboard<T extends Standings>(
  result: T,
  excludedIds: ReadonlySet<string>,
): T {
  if (excludedIds.size === 0) return result;
  return {
    ...result,
    overallScore: applyRankingExclusion(result.overallScore, excludedIds),
    ...(result.directional
      ? {
          directional: {
            ns: {
              ...result.directional.ns,
              overallScore: applyRankingExclusion(
                result.directional.ns.overallScore,
                excludedIds,
              ),
            },
            ew: {
              ...result.directional.ew,
              overallScore: applyRankingExclusion(
                result.directional.ew.overallScore,
                excludedIds,
              ),
            },
          },
        }
      : {}),
  };
}

/**
 * Compute the Swiss VP overall for a set of board rows under the given VP mode.
 * Returns null when there is no Swiss VP mode, so callers fall back to the
 * standard board-pooled overall.
 */
function scoreSwissVp(
  boardRows: ResultRow[],
  matchRows: MatchRow[],
  mode: SwissVpMode,
  expectedBoards: number | undefined,
  field: string,
  sink: DetailSink,
) {
  if (mode === null) return null;
  const matches: SwissPairsMatchDetail<ResultRow>[] = [];
  const score =
    mode === "XIMP"
      ? calculateSwissXimpVpOverall(boardRows, matchRows, {
          expectedBoards,
          matches,
        })
      : calculateSwissMpVpOverall(boardRows, matchRows, {
          expectedBoards,
          matches,
        });
  sink.pairsMatches.push(...matches.map((m) => pairsMatchResult(field, m)));
  return score;
}

/**
 * Everything a scoring run records besides the standings, filled in as each
 * field is scored: the adjusted board scores (scorecard), and the per-line and
 * per-match results (USEBIO export).
 */
interface DetailSink {
  adjusted: AdjustedBoardScore[];
  lines: ScoredLine[];
  pairsMatches: PairsMatchResult[];
  teamMatches: TeamMatchResult[];
}

/** One ruled row as a traveller shows it. */
function roomOf(row: ResultRow): RoomResult {
  const outcome = row.directorOverrideResult ?? row.confirmedResult;
  return {
    section: row.section,
    roundNumber: row.roundNumber,
    tableNumber: row.tableNumber,
    boardNumber: row.boardNumber,
    ns: row.ns,
    ew: row.ew,
    outcome,
    lead: (row.directorOverrideLead ?? row.confirmedLead) as Card | null,
    nsScore: outcome != null ? outcomeToScore(row.boardNumber, outcome) : null,
    seatsSwapped: row.seatsSwapped,
  };
}

function pairsMatchResult(
  field: string,
  m: SwissPairsMatchDetail<ResultRow>,
): PairsMatchResult {
  return {
    field,
    // A match's rows are all in its round's section.
    /* v8 ignore next -- every scored match has at least one board row */
    section: m.rows[0]?.section ?? field,
    round: m.round,
    ns: m.nsId,
    ew: m.ewId,
    nsVp: m.nsVp,
    ewVp: m.ewVp,
    boards: m.rows.map(roomOf),
  };
}

function teamMatchResult(
  field: string,
  m: TeamMatchDetail<ResultRow>,
): TeamMatchResult {
  return {
    field,
    section: m.section,
    round: m.round,
    triple: m.triple,
    home: m.home,
    opponent: m.opponent,
    boards: m.boards.map((b) => ({
      boardNumber: b.boardNumber,
      home: b.home,
      homeRoom: b.homeRow ? roomOf(b.homeRow) : null,
      awayRoom: b.awayRow ? roomOf(b.awayRow) : null,
    })),
    homeScore: m.homeScore,
    opponentScore: m.opponentScore,
    boardsPlayed: m.boardsPlayed,
    void: m.void,
  };
}

/** Collect a teams scorer's matches into the sink, tagged with the field. */
function teamMatchesInto(sink: DetailSink, field: string) {
  const matches: TeamMatchDetail<ResultRow>[] = [];
  return {
    matches,
    flush: () =>
      sink.teamMatches.push(...matches.map((m) => teamMatchResult(field, m))),
  };
}

/**
 * One traveller per board number from the rows that have a result (director
 * override first, else the confirmed result), each scored under the scoring
 * type. Pooling rows from several sections pools them into one traveller.
 *
 * `sectionLabel` is written to each traveller's `section`: the real section
 * for a per-section leaderboard, or a synthetic label (the game id) for the
 * combined one, since its travellers pool every section.
 */
function scoreTravellers(
  boardRows: ResultRow[],
  scoringType: ScoringType,
  sectionLabel: string,
): ScoredBoard[] {
  const scoredBoards: ScoredBoard[] = [];
  for (const [boardNumber, rows] of groupBy(boardRows, (r) =>
    String(r.boardNumber),
  )) {
    // A pair that sits out a round (an odd field in a Mitchell or a stored
    // movement) gets no line for the boards it missed: its percentage, or
    // average cross-IMP, is over the boards it played — EBU White Book §8.80.5.
    // The SIT_OUT rows carry no result, so they are dropped here.
    const linesWithResults = rows.filter(
      (r) => (r.directorOverrideResult ?? r.confirmedResult) != null,
    );
    if (linesWithResults.length === 0) continue;
    const pairTraveller: PairTraveller = {
      type: "PAIR",
      mode: "PAIR",
      board: Number(boardNumber),
      section: sectionLabel,
      // `r.ns`/`r.ew` already carry the OCCUPANT's scored-field id: ordinary
      // seats keep their bare board id, while a §2.4.7 handover seat's stand-in
      // boards carry a distinct `#<occId>` id (rewritten up front in
      // `readLeaderboardInputs`), so the stand-in ranks as its own (excluded)
      // line while still counting for opponents.
      // Each line carries its row through every pass (they all copy the
      // line), so the scored line can be reported with its table and lead.
      lines: linesWithResults.map((r) => ({
        nsId: r.ns,
        ewId: r.ew,
        outcome: (r.directorOverrideResult ??
          r.confirmedResult) as BoardOutcome,
        row: r,
      })),
    };
    scoredBoards.push(scoreBoard(pairTraveller, scoringType));
  }
  return scoredBoards;
}

/**
 * Run one standings pass over the scored boards, writing each board's new
 * lines back in place. `Line` is the line type the pass works on (matchpoint
 * or cross-IMP lines).
 */
function runPass<Line>(
  scoredBoards: ScoredBoard[],
  pass: (
    boards: { board: number; lines: Line[] }[],
  ) => { board: number; lines: Line[] }[],
): void {
  const passed = pass(
    scoredBoards.map((b) => ({ board: b.board, lines: b.lines as Line[] })),
  );
  passed.forEach((b, i) => {
    scoredBoards[i].lines = b.lines as ScoredBoard["lines"];
  });
}

/**
 * Apply the standings passes to the scored boards, in order, before they are
 * summed. They change only the standings; each traveller's own display is
 * untouched.
 *
 * Matchpoints:
 * 1. EBU White Book §4.2.3: equalise boards played a different number of times
 *    (half-table, fouled/short boards) by scaling each short board up to the
 *    full field via Neuberg (or the §4.2.3.3 small-sub-field rule). A no-op
 *    when every board was played the same number of times.
 * 2. §4.1.1.1: an AVE+/AVE− award gives the pair the greater-of-60% /
 *    lesser-of-40% vs its windowed average on the boards it actually played.
 *    (A withdrawn or late pair's missed boards are already rewritten as AVE±
 *    outcomes by `applyAbsences`, so they get the uplift too.)
 * 3. §4.2.6.1: round each board's matchpoints to the nearest whole matchpoint
 *    (exact halves away from the board average). Last, because Neuberg and
 *    the uplift must run at full precision; the overall then sums the rounded
 *    scores, so a published total equals the sum of the shown board scores.
 *
 * Cross-IMPs: the §4.1.1.1 uplift on the IMP scale — an AVE+ board gives the
 * pair the greater of +3 and its average cross-IMP on its other boards, AVE−
 * the lesser of −3 and its average.
 */
function applyStandingsPasses(
  scoredBoards: ScoredBoard[],
  perBoard: string,
): void {
  if (perBoard === "MP") {
    runPass<MatchpointLine>(scoredBoards, equaliseMpBoards);
    runPass<MatchpointLine>(scoredBoards, applyBetterThanAverage);
    runPass<MatchpointLine>(scoredBoards, roundMpBoards);
  } else if (perBoard === "XIMP") {
    runPass<XimpLine>(scoredBoards, applyBetterThanAverageXimpBoards);
  }
}

/**
 * Score a set of board rows into an overall score under the given scoring
 * type: score each board's traveller, apply the standings passes, record the
 * adjusted figures, then sum them with the scoring type's overall plugin.
 * Board-pooled pairs only (MP / Cross-IMP, and the IMP-family fallback).
 */
function scoreBoardsToOverall(
  boardRows: ResultRow[],
  scoringType: ScoringType,
  sectionLabel: string,
  sink: DetailSink,
): OverallScore {
  const combination = getCombination(scoringType);
  const scoredBoards = scoreTravellers(boardRows, scoringType, sectionLabel);
  applyStandingsPasses(scoredBoards, combination.perBoard);

  // Pairs scorings always declare an `overall` plugin, and teams never reach
  // here (they have their own scorers), so a missing one is a wiring error.
  const overallId = combination.overall;
  if (!overallId) {
    throw new Error(
      `Scoring type "${scoringType}" has no overall plugin for the board-pooled path`,
    );
  }
  // Record each pair's figure on each board exactly as the standings sum it,
  // so the personal scorecard shows the same numbers its total is built from.
  sink.adjusted.push(...adjustedBoardScores(sectionLabel, scoredBoards));
  sink.lines.push(...scoredLines(sectionLabel, scoredBoards));
  return getOverallPlugin(overallId).aggregate(
    scoredBoards.map((b) => ({ lines: b.lines })),
  ) as OverallScore;
}

/**
 * Every scored line with its row, after the standings passes: the figures the
 * standings sum, with the table, round and lead the traveller shows.
 */
function scoredLines(field: string, boards: ScoredBoard[]): ScoredLine[] {
  const out: ScoredLine[] = [];
  for (const board of boards) {
    for (const line of board.lines as ((MatchpointLine | XimpLine) & {
      row: ResultRow;
    })[]) {
      const values =
        "nsMatchPoints" in line
          ? {
              nsValue: line.nsMatchPoints,
              ewValue: line.ewMatchPoints,
              top: line.maxMatchPoints,
            }
          : { nsValue: line.nsCrossImps, ewValue: line.ewCrossImps };
      out.push({
        ...roomOf(line.row),
        field,
        outcome: line.outcome,
        ...values,
      });
    }
  }
  return out;
}

/**
 * Each pair's figure on each scored board, from both sides of every line:
 * matchpoints and the board top for MP, cross-IMPs for Cross-IMP.
 */
function adjustedBoardScores(
  field: string,
  boards: ScoredBoard[],
): AdjustedBoardScore[] {
  const out: AdjustedBoardScore[] = [];
  for (const board of boards) {
    for (const line of board.lines as (MatchpointLine | XimpLine)[]) {
      if ("nsMatchPoints" in line) {
        const top = line.maxMatchPoints;
        out.push(
          {
            field,
            boardNumber: board.board,
            pairId: line.nsId,
            value: line.nsMatchPoints,
            top,
          },
          {
            field,
            boardNumber: board.board,
            pairId: line.ewId,
            value: line.ewMatchPoints,
            top,
          },
        );
      } else {
        out.push(
          {
            field,
            boardNumber: board.board,
            pairId: line.nsId,
            value: line.nsCrossImps,
          },
          {
            field,
            boardNumber: board.board,
            pairId: line.ewId,
            value: line.ewCrossImps,
          },
        );
      }
    }
  }
  return out;
}

/**
 * The value a pair line is ranked on, by pair scoring type. Mirrors each
 * overall plugin's `sort` key (MP ranks on percentage, IMP on total imps,
 * Cross-IMP on total cross-imps), so re-ranking a partition here matches how
 * the plugin ranked the pooled field.
 */
function pairRankValue(line: OverallScore["lines"][number]): number {
  if ("totalMP" in line) {
    // No matchpoints available yet (maxMP 0): rank at the 50% it is shown at.
    return line.maxMP > 0 ? line.totalMP / line.maxMP : 0.5;
  }
  /* v8 ignore else -- see the fallback below */
  if ("crossImps" in line) return line.crossImps;
  /* v8 ignore next -- pairRankValue is only called for MP/XIMP pair lines */
  return 0;
}

/**
 * Split a pooled pairs overall score into two independent rankings by seat
 * direction (a two-winner Mitchell: North/South and East/West are separate
 * fields). The per-board matchpointing is unchanged — the same field-wide
 * values are used — but each direction is ranked only within itself, so an NS
 * pair's rank/percentage reflects the NS field only, and likewise for EW.
 *
 * The pooled score's line values are reused verbatim; only rank/tied are
 * recomputed per direction. Only two-winner (direction-qualified) movements are
 * split, where `pairId` is a section-qualified seat ending in NS/EW, so the
 * direction is read straight from it.
 */
function splitByDirection(
  overallScore: OverallScore,
  participants: AssignedPair[],
): Standings["directional"] {
  const forDirection = (direction: "NS" | "EW") => {
    const lines = overallScore.lines.filter(
      (l) => "pairId" in l && parseSeat(l.pairId).direction === direction,
    );
    // Re-rank within this direction's field, dropping the pooled rank/tied and
    // recomputing them from the same value the plugin sorted on.
    const reranked = rank(
      lines.map(({ ...rest }) => rest),
      pairRankValue,
    ) as OverallScore["lines"];

    const directionParticipants = participants.filter(
      (p) => parseSeat(p.initialSeat).direction === direction,
    );

    return {
      overallScore: { ...overallScore, lines: reranked } as OverallScore,
      participants: directionParticipants,
    };
  };

  return { ns: forDirection("NS"), ew: forDirection("EW") };
}

/**
 * The "no boards played" baseline line for one competitor, matching the shape
 * each scoring variant produces. Every value is the natural starting point:
 * zero matchpoints out of zero (shown as 50% by the percentage view), zero
 * IMPs / cross-IMPs / VPs / net IMPs, or nothing-won-of-nothing for a
 * board-comparison teams game. The id field (`pairId` / `teamId`) is set from
 * the roster id by the caller.
 */
function baselineLine(
  type: OverallScore["type"],
  id: string,
): OverallScore["lines"][number] {
  const idField = type.startsWith("TEAM") ? { teamId: id } : { pairId: id };
  switch (type) {
    case "PAIR_MP":
      return {
        ...idField,
        totalMP: 0,
        maxMP: 0,
      } as OverallScore["lines"][number];
    case "PAIR_XIMP":
      return { ...idField, crossImps: 0 } as OverallScore["lines"][number];
    case "PAIR_SWISS_VP":
    case "TEAM_SWISS_VP":
      return {
        ...idField,
        totalVP: 0,
        vpByRound: {},
      } as OverallScore["lines"][number];
    case "TEAM_IMP_AGG":
      return {
        ...idField,
        totalImps: 0,
        impsByRound: {},
      } as OverallScore["lines"][number];
    case "TEAM_BAM":
    case "TEAM_PAB":
      return {
        ...idField,
        totalWon: 0,
        totalPlayed: 0,
        byRound: {},
      } as OverallScore["lines"][number];
  }
}

/**
 * Seed the leaderboard with every seated competitor so the standings list the
 * whole field from the start — before any board is played — rather than being
 * empty until results arrive. For each roster id not already in the scored
 * lines (and not excluded from the ranking), a baseline line is appended
 * (50% for matchpoints, zero for IMP/Cross-IMP/VP/net-IMP/boards-won), then the
 * field is re-ranked so places stay contiguous. Competitors with real results
 * keep them untouched; this only fills the gaps.
 *
 * Excluded ids (§2.4.9 without-standing, handover stand-ins, empty
 * expected-late seats) are never baselined — the subsequent exclusion pass
 * would drop them anyway, and they are not part of the ranked field.
 */
function padBaselineLines(
  overallScore: OverallScore,
  rosterIds: string[],
  excludedIds: ReadonlySet<string>,
): OverallScore {
  // Pad per competitor: every roster id that has no scored line yet gets a
  // baseline line, whether nothing has been played or only part of the field
  // has results. The roster ids are the participants' board ids (`anchorId ??
  // initialSeat`, see `toParticipant`; a team's home NS seat) — the same ids
  // the board rows, and therefore the scored lines, are keyed on, and the same
  // ids the views resolve names against. So a competitor with results is
  // matched and left untouched; only the gaps are filled.
  const scoredIds = new Set(overallScore.lines.map(lineIdOf));
  const baselineIds = rosterIds.filter(
    (id) => !excludedIds.has(id) && !scoredIds.has(id),
  );
  if (baselineIds.length === 0) return overallScore;

  // Re-rank the merged field on the same value the scorers sort on so places
  // stay contiguous. Strip the scored lines' old rank/tied first.
  const merged = [
    ...overallScore.lines.map(({ rank: _rank, tied: _tied, ...rest }) => rest),
    ...baselineIds.map((id) => baselineLine(overallScore.type, id)),
  ] as OverallScore["lines"];

  return {
    ...overallScore,
    lines: rank(merged, pairOrTeamRankValue),
  } as OverallScore;
}

/** The ranking id of an overall line: `pairId` (pairs) or `teamId` (teams). */
function lineIdOf(line: OverallScore["lines"][number]): string {
  if ("pairId" in line) return line.pairId;
  /* v8 ignore next -- every overall line carries either pairId or teamId */
  return "teamId" in line ? line.teamId : "";
}

/** Rank value for any overall line variant (pairs or teams). */
function pairOrTeamRankValue(line: OverallScore["lines"][number]): number {
  // A pair with no boards yet (maxMP 0) ranks at the 50% it is shown at.
  if ("totalMP" in line)
    return line.maxMP > 0 ? line.totalMP / line.maxMP : 0.5;
  if ("crossImps" in line) return line.crossImps;
  if ("totalVP" in line) return line.totalVP;
  if ("totalImps" in line) return line.totalImps;
  /* v8 ignore else -- see the fallback below */
  if ("totalWon" in line) return line.totalWon;
  /* v8 ignore next -- all OverallScore line variants are covered above */
  return 0;
}

/**
 * How an event is scored, decided once from its classification and movement
 * and shared by every field it ranks.
 */
interface ScoringSettings {
  /**
   * Which standings to build: teams on boards won (BAM/PAB), on total net IMPs,
   * or on Victory Points; otherwise pairs (Swiss VP or board-pooled).
   */
  method:
    | { kind: "teamsBoardComparison"; scoring: BoardComparisonScoring }
    | { kind: "teamsImpAggregate" }
    | { kind: "teamsVp" }
    | { kind: "pairs" };
  scoringType: ScoringType;
  /** Swiss Pairs scored by VP, and how; null for board-pooled pairs. */
  swissVpMode: SwissVpMode;
  /**
   * A barometer teams movement (Swiss Teams: every table plays the same boards
   * each round) drives the per-round table; a fixed schedule (Round Robin)
   * drives the cumulative table.
   */
  barometer: boolean;
  /** A two-winner pairs movement: also rank NS and EW separately. */
  twoWinner: boolean;
  /**
   * Boards per teams match, to size the §3.3.9 void split (AVE+/AVE− over
   * ⌈N/2⌉ boards). Undefined when unknown, when the void scorer falls back to
   * the flat §3.3.6.1 scoring.
   */
  expectedBoards: number | undefined;
}

/** One field to rank: every section pooled, or a single section. */
interface Field {
  /**
   * The field's name on travellers and match detail: the section letter, or
   * the combined label (the game id) when every section is pooled.
   */
  label: string;
  rows: ResultRow[];
  matches: MatchRow[];
  pairs: AssignedPair[];
  teams: AssignedTeam[];
  withdrawals: WithdrawalRecord[];
}

/** Adds the baseline zero lines for a roster (or leaves the score alone). */
type Pad = (overallScore: OverallScore, rosterIds: string[]) => OverallScore;

/** The method of `settings` as the tagged union for the format. */
function scoringMethod(
  format: EventClassification["format"],
): ScoringSettings["method"] {
  switch (format) {
    case "TEAMS_BAM":
      return { kind: "teamsBoardComparison", scoring: "BAM" };
    case "TEAMS_PAB":
      return { kind: "teamsBoardComparison", scoring: "PAB" };
    case "TEAMS_IMP_AGG":
      return { kind: "teamsImpAggregate" };
    case "TEAMS_VP":
      return { kind: "teamsVp" };
    default:
      return { kind: "pairs" };
  }
}

/**
 * Rank one field under the event's scoring method, recording its match and
 * line detail in `sink`. Teams formats rank the field's teams; pairs formats
 * rank its pairs (Swiss VP, else board-pooled), and a two-winner Mitchell is
 * also split into NS and EW rankings. `pad` adds the baseline zero lines.
 */
function scoreField(
  field: Field,
  settings: ScoringSettings,
  sink: DetailSink,
  pad: Pad,
): Standings {
  const { method, barometer, expectedBoards } = settings;

  // Every teams format ranks the field's teams the same way: score with a
  // match collector, pad the team roster, then record the matches.
  const teamStandings = (
    score: (matches: TeamMatchDetail<ResultRow>[]) => OverallScore,
  ): Standings => {
    const detail = teamMatchesInto(sink, field.label);
    const overallScore = pad(
      score(detail.matches),
      field.teams.map((t) => t.id),
    );
    detail.flush();
    return {
      type: overallScore.type,
      overallScore,
      participants: field.teams,
    };
  };

  switch (method.kind) {
    case "teamsBoardComparison":
      return teamStandings((matches) =>
        calculateTeamsBoardComparisonOverall(field.rows, field.matches, {
          barometer,
          scoring: method.scoring,
          expectedBoards,
          matches,
        }),
      );
    case "teamsImpAggregate":
      return teamStandings((matches) =>
        calculateTeamsImpAggregateOverall(field.rows, field.matches, {
          barometer,
          matches,
        }),
      );
    case "teamsVp": {
      // §2.4.3–§2.4.6: a withdrawn team's unplayed matches score as a §3.3.9
      // void (withdrawer AVE−, opponent AVE+). Synthesise those rulings
      // in-memory onto the match rows before scoring — never persisted.
      const ruledMatches = applyTeamWithdrawalRulings(
        field.matches,
        field.withdrawals,
        field.rows,
      );
      return teamStandings((matches) =>
        calculateTeamsVpOverall(field.rows, ruledMatches, {
          expectedBoards,
          matches,
        }),
      );
    }
    case "pairs": {
      const overallScore = pad(
        scoreSwissVp(
          field.rows,
          field.matches,
          settings.swissVpMode,
          expectedBoards,
          field.label,
          sink,
        ) ??
          scoreBoardsToOverall(
            field.rows,
            settings.scoringType,
            field.label,
            sink,
          ),
        field.pairs.map((p) => p.id),
      );
      return {
        type: overallScore.type,
        overallScore,
        participants: field.pairs,
        // Two-winner Mitchell: also expose NS and EW as separate rankings.
        // Swiss VP is one-winner, so only split the board-pooled overall.
        ...(settings.twoWinner && settings.swissVpMode === null
          ? { directional: splitByDirection(overallScore, field.pairs) }
          : {}),
      };
    }
  }
}

/** Group items by a key, keeping first-seen key order and item order. */
function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) {
      group.push(item);
    } else {
      groups.set(key, [item]);
    }
  }
  return groups;
}

/**
 * Split the whole event into one field per section, in ascending letter order.
 * A section exists when it has board rows or seated pairs. Seats, withdrawers
 * and teams are section-qualified by seat (a team by its home NS seat, e.g.
 * "A1NS"), so each section sees only its own.
 */
function sectionFields(event: Field): Field[] {
  const rows = groupBy(event.rows, (r) => r.section);
  const withdrawals = groupBy(event.withdrawals, (w) => sectionOf(w.seat));
  const matches = groupBy(event.matches, (m) => m.section);
  const pairs = groupBy(event.pairs, (p) => sectionOf(p.initialSeat));
  const teams = groupBy(event.teams, (t) => sectionOf(t.id));

  return Array.from(new Set([...rows.keys(), ...pairs.keys()]))
    .sort()
    .map((section) => ({
      label: section,
      rows: rows.get(section) ?? [],
      matches: matches.get(section) ?? [],
      pairs: pairs.get(section) ?? [],
      teams: teams.get(section) ?? [],
      withdrawals: withdrawals.get(section) ?? [],
    }));
}

/** The game settings that choose the scoring method. */
export interface EventSettings {
  gameType: GameType;
  scoringType: ScoringType;
  movement: SelectedMovement | null;
  /** Whether a multi-section game also gets a combined ranking. */
  combinedRanking: boolean;
  /** Section label used when all sections are pooled (the game id). */
  combinedLabel: string;
}

/** Who can be ranked: seated pairs (pairs games) and teams (teams games). */
export interface EventParticipants {
  pairs: AssignedPair[];
  teams: AssignedTeam[];
}

export interface ScoreOptions {
  /**
   * Which standings to compute. "both" (the default) honours
   * `combinedRanking`; "combined" always computes the combined standings;
   * "sections" computes only the per-section standings.
   */
  scope?: "both" | "combined" | "sections";
  /**
   * Add a zero line for every seated competitor with no result. Default true;
   * false for the §3.5 replay, which must reproduce the exact field that drew
   * a past Swiss round.
   */
  baseline?: boolean;
}

/**
 * One pair's score on one board after every standings pass (Neuberg
 * equalisation, better than average, rounding) — the figure the standings sum.
 * Board-pooled pairs events only.
 */
export interface AdjustedBoardScore {
  /**
   * The field the board was scored in: the section, or the combined label
   * (the game id) when every section is pooled.
   */
  field: string;
  boardNumber: number;
  /** The pair's scored id, as on the ruled board rows. */
  pairId: string;
  /** Matchpoints for MP; cross-IMPs for Cross-IMP. */
  value: number;
  /** MP only: the board top the matchpoints are out of. */
  top?: number;
}

export interface EventScore {
  classification: EventClassification;
  /**
   * Board-pooled pairs only: each pair's adjusted board scores, for every
   * field that was scored, so the scorecard shows the same figures the
   * standings were built from. Empty for every other format.
   */
  adjustedBoards: AdjustedBoardScore[];
  /**
   * Board-pooled pairs only: every scored traveller line after the standings
   * passes (the figures the standings sum), per field. Empty otherwise.
   */
  lines: ScoredLine[];
  /** Swiss Pairs only: every head-to-head match as scored, per field. */
  pairsMatches: PairsMatchResult[];
  /** Teams formats only: every match and triple comparison, per field. */
  teamMatches: TeamMatchResult[];
  /**
   * The combined standings. Null when not requested, or when combined ranking
   * is off for a multi-section game.
   */
  overall: Standings | null;
  /** One entry per section, in ascending letter order (empty when not requested). */
  sections: SectionStandings[];
}

/** Whether a classified event needs match rows to score (teams, Swiss Pairs VP). */
export function scoringNeedsMatches(
  classification: EventClassification,
): boolean {
  return (
    scoringNeedsTeams(classification) || classification.swissVpMode !== null
  );
}

/** Whether a classified event ranks teams (and so needs the teams roster). */
export function scoringNeedsTeams(
  classification: EventClassification,
): boolean {
  return (
    classification.format === "TEAMS_VP" ||
    classification.format === "TEAMS_IMP_AGG" ||
    classification.format === "TEAMS_BAM" ||
    classification.format === "TEAMS_PAB"
  );
}

/**
 * Score a whole event: choose the method from the event's classification,
 * score the combined field and/or each section, pad the baseline field, split
 * a two-winner Mitchell by direction, and drop the excluded participants from
 * the ranking (their results stay in the field for their opponents).
 */
export function scoreEvent(
  event: EventSettings,
  ruled: RuledEvent,
  participants: EventParticipants,
  options: ScoreOptions = {},
): EventScore {
  const { scope = "both", baseline = true } = options;
  const { movement } = event;
  const classification = classifyEvent(
    event.gameType,
    event.scoringType,
    movement,
  );
  const settings: ScoringSettings = {
    method: scoringMethod(classification.format),
    scoringType: event.scoringType,
    swissVpMode: classification.swissVpMode,
    barometer: movement?.source === "SWISS_TEAMS",
    twoWinner: isTwoWinnerPairs(event.gameType, movement),
    expectedBoards: boardsPerRoundOf(movement) ?? undefined,
  };

  const { rows, matches, withdrawals, excludedFromRanking } = ruled;
  const wholeEvent: Field = {
    label: event.combinedLabel,
    rows,
    matches,
    pairs: participants.pairs,
    teams: participants.teams,
    withdrawals,
  };
  const sink: DetailSink = {
    adjusted: [],
    lines: [],
    pairsMatches: [],
    teamMatches: [],
  };

  const padBaseline: Pad = (overallScore, rosterIds) =>
    padBaselineLines(overallScore, rosterIds, excludedFromRanking);
  // The §3.5 as-of replay (baseline off) must reproduce the exact field that
  // drove a past Swiss draw, so its sections get no baseline lines. The
  // combined standings are always padded.
  const padSection: Pad = baseline
    ? padBaseline
    : (overallScore) => overallScore;

  // Sections are scored before the combined field, so their detail comes
  // first in the sink.
  const sections =
    scope === "combined"
      ? []
      : sectionFields(wholeEvent).map((field): SectionStandings =>
          excludeFromLeaderboard(
            {
              section: field.label,
              ...scoreField(field, settings, sink, padSection),
            },
            excludedFromRanking,
          ),
        );

  // The director can turn off the combined overall ranking for a multi-section
  // event, keeping sections separate. It stays on by default, and is always
  // produced for a single-section game (where "combined" and the one section
  // are identical anyway).
  const showCombined =
    scope === "combined" ||
    (scope === "both" && (event.combinedRanking || sections.length <= 1));

  const overall = showCombined
    ? excludeFromLeaderboard(
        scoreField(wholeEvent, settings, sink, padBaseline),
        excludedFromRanking,
      )
    : null;

  return {
    classification,
    adjustedBoards: sink.adjusted,
    lines: sink.lines,
    pairsMatches: sink.pairsMatches,
    teamMatches: sink.teamMatches,
    overall,
    sections,
  };
}
