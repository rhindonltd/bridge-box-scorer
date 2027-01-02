import type { TimerState } from "@/modules/timer";

/** How the director enters play time: per round, or per board (× boards/round). */
export type TimingMode = "perRound" | "perBoard";

/** Seconds as the form's minutes and seconds fields. */
export function splitMinutesSeconds(total: number): {
  minutes: number;
  seconds: number;
} {
  return { minutes: Math.floor(total / 60), seconds: total % 60 };
}

/**
 * The play time to show after switching timing mode, so the actual play time
 * per round stays the same: a per-round total splits down to a per-board figure
 * (÷ boards/round), and a per-board figure scales up to the per-round total
 * (× boards/round). Unchanged when the mode is the same, or when boards/round
 * is not known yet (no movement chosen), which would divide by zero.
 */
export function playSecondsForMode(
  entered: number,
  from: TimingMode,
  to: TimingMode,
  boardsPerRound: number,
): number {
  if (from === to || boardsPerRound <= 0) return entered;
  return to === "perBoard"
    ? Math.round(entered / boardsPerRound)
    : entered * boardsPerRound;
}

/**
 * The form fields a saved timer state reopens with. `playDuration` is always
 * stored as the per-round total, so for a per-board timer it is divided back
 * down by boards/round to recover what the director entered. A state saved
 * before the timing mode was recorded is per-round.
 *
 * `boardsPerRound` is the section's, when its movement decides it; otherwise
 * the saved state's.
 */
export function formFromTimerState(
  state: TimerState,
  boardsPerRound: number = state.boardsPerRound,
): {
  timingMode: TimingMode;
  play: { minutes: number; seconds: number };
  move: { minutes: number; seconds: number };
} {
  const timingMode = state.timingMode ?? "perRound";
  const playSeconds =
    timingMode === "perBoard" && boardsPerRound > 0
      ? Math.round(state.playDuration / boardsPerRound)
      : state.playDuration;
  return {
    timingMode,
    play: splitMinutesSeconds(playSeconds),
    move: splitMinutesSeconds(state.moveDuration),
  };
}
