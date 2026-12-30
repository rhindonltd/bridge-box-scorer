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
import { calculateSwissXimpVpOverall } from "@/modules/scoring/swiss/swiss-ximp-vp-overall";
import { calculateSwissMpVpOverall } from "@/modules/scoring/swiss/swiss-mp-vp-overall";
import { PairTraveller } from "@/model/traveller";
import type { SwissPairsMatchDetail } from "@/modules/scoring/swiss/swiss-vp-overall";
import type { ScoredLine } from "@/model/event-detail";
import { BoardOutcome } from "@/model/score";
import { OverallScore } from "@/model/leaderboard";
import type { MatchRow, ResultRow } from "@/model/result-row";
import type { ScoringType } from "@/model/game-types";
import type { SwissVpMode } from "@/model/event-format";
import type { DetailSink, AdjustedBoardScore } from "./types";
import { pairsMatchResult, roomOf } from "./detail-records";
import { groupBy } from "@/model/group-by";

/**
 * Pairs scoring: Swiss Pairs by Victory Points, or board-pooled (each board
 * scored as a traveller, the White Book standings passes applied, then summed).
 */

/**
 * Compute the Swiss VP overall for a set of board rows under the given VP mode.
 * Returns null when there is no Swiss VP mode, so callers fall back to the
 * standard board-pooled overall.
 */
export function scoreSwissVp(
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
 * Board-pooled pairs only: MP and Cross-IMP. A pairs game with a teams
 * scoring type (IMP, IMP→VP, BAM, Point-a-Board) throws below; the create and
 * edit APIs refuse that combination (`isScoringTypeFor` in `@/model`).
 */
export function scoreBoardsToOverall(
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
