/**
 * play-flow, pure entry (see README.md in this folder).
 *
 * The player's side of a session: the schedule a pair plays (built from its
 * board rows), where a seat is in it (the current round, resting rounds and the
 * within-round position), the dual-side confirmation rule for submitted
 * results, the table round status, and the player's screen flow. Pure: the
 * core reads the rows and submissions and passes them in; the hooks and socket
 * handlers drive it. Browser-safe.
 */

// The pair's schedule.
export {
  buildScheduleRounds,
  type PairBoardRow,
  type ScheduleHalfMatch,
} from "./schedule";

// When a team scores up.
export {
  boardsSinceScoreBreak,
  scoreBreakRounds,
  teamOfPair,
} from "./score-breaks";
// Where a seat is in the event.
export {
  resolvePlayPhase,
  type ResolvedPlayState,
  type WithinRoundPosition,
} from "./play-position";

// Dual-side confirmation of a board's result.
export {
  reconcileSubmissions,
  type Reconciliation,
} from "./reconcile-submissions";

// Whether a pair has played a board (so may see its hands).
export { hasPlayedBoard } from "./played-board";
// Whether a board has a result entered.
export { isBoardEntered } from "./round-status";

// The player's screen flow.
export {
  playReducer,
  playStateFromResolved,
  type PlayAction,
  type PlayState,
  type Schedule,
} from "./play-state-machine";
export { followServer } from "./follow-server";
