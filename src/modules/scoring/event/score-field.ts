import { calculateTeamsVpOverall } from "@/modules/scoring/swiss/teams-vp-overall";
import { applyTeamWithdrawalRulings } from "@/modules/scoring/swiss/team-withdrawal";
import { calculateTeamsImpAggregateOverall } from "@/modules/scoring/swiss/teams-imp-aggregate-overall";
import {
  BoardComparisonScoring,
  calculateTeamsBoardComparisonOverall,
} from "@/modules/scoring/swiss/teams-board-comparison-overall";
import type { TeamMatchDetail } from "@/modules/scoring/swiss/match-detail";
import { OverallScore } from "@/model/leaderboard";
import type { ResultRow } from "@/model/result-row";
import type { ScoringType } from "@/model/game-types";
import type { EventClassification, SwissVpMode } from "@/model/event-format";
import type { DetailSink, Standings } from "./types";
import type { Field } from "./fields";
import { teamMatchesInto } from "./detail-records";
import { scoreSwissVp, scoreBoardsToOverall } from "./board-pooled";
import { splitByDirection } from "./rankings";

/** Ranking one field under the event's scoring method. */

/**
 * How an event is scored, decided once from its classification and movement
 * and shared by every field it ranks.
 */
export interface ScoringSettings {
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

/** Adds the baseline zero lines for a roster (or leaves the score alone). */
export type Pad = (
  overallScore: OverallScore,
  rosterIds: string[],
) => OverallScore;

/** The method of `settings` as the tagged union for the format. */
export function scoringMethod(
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
export function scoreField(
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
