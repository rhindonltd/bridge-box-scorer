import type {
  PairsMatchResult,
  ScoredLine,
  TeamMatchResult,
} from "@/model/event-detail";
import { AssignedPair, AssignedTeam } from "@/model/participants";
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
} from "@/model/event-format";
import type {
  DetailSink,
  SectionStandings,
  Standings,
  AdjustedBoardScore,
} from "./types";
import { type Field, sectionFields } from "./fields";
import {
  type ScoringSettings,
  type Pad,
  scoringMethod,
  scoreField,
} from "./score-field";
import { excludeFromLeaderboard, padBaselineLines } from "./rankings";

/**
 * Event scoring: turn an event's ruled rows into standings — the combined
 * (all sections pooled) ranking and one ranking per section. Pure; the core
 * reads the rows, applies the rulings (`@/modules/rulings`) and passes the
 * result here. See docs/design/modules.md §9.
 */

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

export type { AdjustedBoardScore, SectionStandings, Standings } from "./types";
