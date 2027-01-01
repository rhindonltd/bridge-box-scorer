/**
 * Timer phases.
 *
 * - `play` / `move` / `break`: the normal rhythm — play a round, then a short
 *   move changeover (or a scheduled break) into the next round's play.
 * - `awaitingDraw`: a Swiss-only, open-ended pause between rounds. When a Swiss
 *   round's play ends there is no fixed next round to move into — the director
 *   must draw the next round from standings first. The timer stops counting and
 *   sits in this phase until the draw is committed, which starts the next
 *   round's play. It has no duration and is never scheduled to auto-advance.
 * - `finished`: terminal. `null`: configured but not started.
 */
type Phase = "move" | "play" | "break" | "awaitingDraw" | "finished" | null;

/**
 * A break scheduled in the gap after a given round. Breaks replace the `move`
 * phase for that gap (they never stack). A break is specified in one of two
 * input modes:
 *
 * - `duration`: a fixed length in seconds.
 * - `resumeTime`: an absolute wall-clock time (ms since epoch) at which play
 *   should resume. The break's length is derived from the projected end of the
 *   preceding play segment and this resume time.
 */
export type BreakConfig =
  | {
      /** Break replaces the move gap after this round number (1-based). */
      afterRound: number;
      mode: "duration";
      /** Fixed break length in seconds. */
      durationSeconds: number;
    }
  | {
      afterRound: number;
      mode: "resumeTime";
      /** Absolute wall-clock time (ms since epoch) at which play resumes. */
      resumeAtMs: number;
    };

export type TimerState = {
  version: number;
  phase: Phase;

  board: number;
  round: number;

  boardsPerRound: number;
  totalRounds: number;

  playDuration: number;
  moveDuration: number;

  /**
   * How the director entered the play duration. `playDuration` is always the
   * effective per-round total the engine runs on; this field records only
   * whether that total was typed directly ("perRound") or derived from a
   * per-board figure ("perBoard"), so the setup form can restore the correct
   * toggle and re-derive the per-board input on reload. Optional for backwards
   * compatibility with previously-persisted timer state (absent → per-round).
   */
  timingMode?: "perRound" | "perBoard";

  /**
   * Scheduled breaks, keyed by the round they follow. A break replaces the
   * move phase for that gap. Optional for backwards compatibility with
   * previously-persisted timer state.
   */
  breaks?: BreakConfig[];

  /**
   * Number of seconds before the end of a play phase at which the display
   * should show its "last minute" warning. Optional for backwards
   * compatibility; defaults to 60 when absent.
   */
  warningSeconds?: number;

  /**
   * Whether this timer must wait for the director to draw the next round
   * between rounds (Swiss Pairs / Swiss Teams), rather than auto-advancing
   * through a move/break into the next round's play. When true, the end of a
   * round's play enters the open-ended {@link Phase} `awaitingDraw` instead,
   * and committing the next round's draw starts its play. Absent/false for
   * ordinary events with a fixed, fully-known movement. Optional for backwards
   * compatibility with previously-persisted timer state.
   */
  requiresDrawBetweenRounds?: boolean;
  /**
   * Swiss only: the highest round whose draw the director has accepted. Saved
   * with the rest of the state (the same write), so a draw accepted during a
   * break is still known after a restart: when the break ends the timer moves
   * straight into that round's move countdown instead of waiting. Round 1 is
   * drawn at the start. Optional; absent means no draw beyond what the timer
   * is on.
   */
  drawnRound?: number;
  isRunning: boolean;
  phaseStartedAt: number | null;
  remainingMs: number | null;
  /**
   * True when the Bridge Box restarted while this timer was running and its
   * phase ran out before the box came back, so the timer was paused rather
   * than jumping on unseen. Cleared by the director's next action on the
   * timer (resume, adjust, next or previous). Optional; absent means false.
   */
  pausedByRestart?: boolean;

  /**
   * Full duration (ms) of the current break phase, frozen when the break is
   * entered. Unlike play/move phases whose duration comes from the configured
   * play/move durations, a break's length can be dynamic (resume-time mode), so
   * it is captured here and used as the phase duration while the break runs.
   * Null outside of break phases.
   */
  breakDurationMs?: number | null;
};

/**
 * Configuration for a timer, independent of any running state. This is what a
 * director edits during game setup: phase lengths, breaks, and warning
 * threshold. It carries no live/running fields.
 */
export interface TimerConfig {
  boardsPerRound: number;
  totalRounds: number;
  playDuration: number;
  moveDuration: number;
  breaks?: BreakConfig[];
  warningSeconds?: number;
  /**
   * Whether rounds are gated on the director drawing the next round (Swiss).
   * See {@link TimerState.requiresDrawBetweenRounds}.
   */
  requiresDrawBetweenRounds?: boolean;
  /**
   * How the play duration was entered ("perRound" total vs a "perBoard" figure
   * multiplied up). Recorded so the setup form can restore the toggle on
   * reload. Optional; absent means per-round.
   */
  timingMode?: "perRound" | "perBoard";
}

/**
 * Build a "configured but not started" timer state from a {@link TimerConfig}.
 *
 * This represents a timer the director has set up during game setup but which
 * has not begun running: `phase` is `null` and `isRunning` is false, so the
 * scheduler will never advance it and clients render it as not-yet-started. It
 * is promoted to a live, running state when the game is started.
 */
export function buildConfiguredTimerState(config: TimerConfig): TimerState {
  return {
    version: 1,
    phase: null,
    board: 1,
    round: 1,
    boardsPerRound: config.boardsPerRound,
    totalRounds: config.totalRounds,
    playDuration: config.playDuration,
    moveDuration: config.moveDuration,
    timingMode: config.timingMode,
    breaks: config.breaks ?? [],
    warningSeconds: config.warningSeconds,
    requiresDrawBetweenRounds: config.requiresDrawBetweenRounds,
    isRunning: false,
    phaseStartedAt: null,
    remainingMs: null,
    breakDurationMs: null,
  };
}

/** Default warning threshold (seconds) when a state has none configured. */
export const DEFAULT_WARNING_SECONDS = 60;

export function getWarningSeconds(state: Pick<TimerState, "warningSeconds">) {
  return state.warningSeconds ?? DEFAULT_WARNING_SECONDS;
}
