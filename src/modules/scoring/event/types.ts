import type {
  PairsMatchResult,
  ScoredLine,
  TeamMatchResult,
} from "@/model/event-detail";
import { OverallScore } from "@/model/leaderboard";
import { AssignedPair, AssignedTeam } from "@/model/participants";

/** Types shared by the event-scoring files. */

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

/**
 * Everything a scoring run records besides the standings, filled in as each
 * field is scored: the adjusted board scores (scorecard), and the per-line and
 * per-match results (USEBIO export).
 */
export interface DetailSink {
  adjusted: AdjustedBoardScore[];
  lines: ScoredLine[];
  pairsMatches: PairsMatchResult[];
  teamMatches: TeamMatchResult[];
}
