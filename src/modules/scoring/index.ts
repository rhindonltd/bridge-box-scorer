/**
 * Scoring: turn ruled rows into numbers — per-board scores, the passes that
 * adjust them, and the standings for the whole event. Pure and browser-safe;
 * depends only on the kernel (`@/model`). See docs/design/modules.md §9.
 *
 * Everything outside `src/modules/scoring` imports from here, never from the
 * module's internal files.
 */

/* ---------- whole event ---------- */
export {
  scoreEvent,
  scoringNeedsMatches,
  scoringNeedsTeams,
  type AdjustedBoardScore,
  type EventParticipants,
  type EventScore,
  type EventSettings,
  type SectionStandings,
  type Standings,
} from "./event/score-event";
export type { RuledEvent } from "@/model/ruled-event";

/* ---------- per board ---------- */
export { scoreBoard, type ScoredBoard } from "./traveller/score-traveller";
export { type MatchpointLine } from "./traveller/pair/mp";
export type { ImpLine } from "./traveller/pair/imp";
export { type XimpLine } from "./traveller/pair/x-imp";

/* ---------- plugins (per-board and overall scoring) ---------- */
export { getCombination } from "./plugins/registry";
export { impVpWinner } from "./swiss/imp-vp-table";
export { teamRoomsImps, type TeamMatchRow } from "./swiss/team-match";

/* ---------- teams board result (shown by results-views) ---------- */
export {
  teamBoardResult,
  type TeamBoardResult,
  type TeamBoardResultLine,
} from "./swiss/team-board-result";
