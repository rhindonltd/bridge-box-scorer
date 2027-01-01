import {
  DEFAULT_WARNING_SECONDS,
  TimerState,
  getWarningSeconds,
} from "@/modules/timer/timer-state";
import {
  gapPhaseAfterRound,
  resolveBreakDurationMs,
} from "@/modules/timer/breaks";

export function deriveTimerView(state: TimerState | null, now: number) {
  if (!state) {
    return {
      remaining: 0,
      phase: null,
      round: null,
      title: "Connecting…",
      isRunning: false,
      projectedEndDate: new Date(),
      nextRoundStartDate: null,
      warningSeconds: DEFAULT_WARNING_SECONDS,
      pausedByRestart: false,
    };
  }

  const playMs = state.playDuration * 1000;
  const moveMs = state.moveDuration * 1000;
  // The current break's full length. The engine freezes it in
  // `breakDurationMs` on entering the break and clears `remainingMs` while the
  // timer runs (as for every phase), so a running break must be timed from
  // `breakDurationMs`. `remainingMs` is the fallback for a state saved without
  // it.
  const breakMs = state.breakDurationMs ?? state.remainingMs ?? 0;

  // In a Swiss event a break is followed by the move to the new draw's tables;
  // in every other event the break replaces the move.
  const moveAfterBreakMs = state.requiresDrawBetweenRounds ? moveMs : 0;
  // Milliseconds occupied by the gap after `round`. Resume-time breaks are
  // resolved against `gapStartMs`, the projected wall-clock time at which that
  // gap begins.
  function gapMsAfterRound(round: number, gapStartMs: number): number {
    const gap = gapPhaseAfterRound(state!, round);
    if (gap.kind === "break") {
      return resolveBreakDurationMs(gap.config, gapStartMs) + moveAfterBreakMs;
    }
    return moveMs;
  }

  function computeRemainingSessionMs(clock: number): number {
    if (!state || state.phase === "finished") {
      return 0;
    }
    // A Swiss timer waiting for the draw has no fixed remaining session.
    if (state.phase === "awaitingDraw") {
      return 0;
    }
    // Before the game is started the timer is configured but not yet running
    // (phase `null`): it is about to begin round `state.round` (1) in play, so
    // treat it exactly like the start of a play phase for the projected-end
    // walk. Without this the session total collapses to 0 and the projected
    // end shows the current time.
    const phase = state.phase ?? "play";

    let remainingCurrentPhaseMs: number;

    if (!state.isRunning) {
      remainingCurrentPhaseMs =
        state.remainingMs ?? (phase === "move" ? moveMs : playMs);
    } else {
      const elapsed = clock - state.phaseStartedAt!;
      const phaseDurationMs =
        phase === "play" ? playMs : phase === "move" ? moveMs : breakMs;
      remainingCurrentPhaseMs = Math.max(0, phaseDurationMs - elapsed);
    }

    // Walk forward from the current position, accumulating remaining time and
    // tracking the projected wall-clock cursor so resume-time breaks resolve
    // against the projected start of their gap.
    let total = remainingCurrentPhaseMs;
    let cursor = clock + remainingCurrentPhaseMs;

    if (phase === "play") {
      // The gap after the current round, then every subsequent round.
      for (let round = state.round; round < state.totalRounds; round++) {
        const gap = gapMsAfterRound(round, cursor);
        total += gap;
        cursor += gap;
        total += playMs;
        cursor += playMs;
      }
      return total;
    }

    /* v8 ignore else -- unreachable: finished/awaitingDraw return early above and the only remaining phases are play, move and break */
    if (phase === "move" || phase === "break") {
      // The current gap belongs to the round after the previous play; the play
      // for `state.round` still needs to happen, then subsequent rounds. A
      // Swiss break still has the move after it.
      if (phase === "break") {
        total += moveAfterBreakMs;
        cursor += moveAfterBreakMs;
      }
      total += playMs;
      cursor += playMs;
      for (let round = state.round; round < state.totalRounds; round++) {
        const gap = gapMsAfterRound(round, cursor);
        total += gap;
        cursor += gap;
        total += playMs;
        cursor += playMs;
      }
      return total;
    }

    /* v8 ignore next -- unreachable: finished/awaitingDraw return early above and the remaining phases (play, move, break) are all handled */
    return total;
  }

  const getRemaining = () => {
    if (state.phase === "finished") return 0;

    // `awaitingDraw` is open-ended — there is no countdown to show.
    if (state.phase === "awaitingDraw") return 0;

    if (state.phase === "break") {
      if (!state.isRunning) {
        return Math.ceil((state.remainingMs ?? 0) / 1000);
      }
      if (!state.phaseStartedAt) return Math.ceil(breakMs / 1000);
      const elapsed = now - state.phaseStartedAt;
      return Math.max(0, Math.ceil((breakMs - elapsed) / 1000));
    }

    const duration =
      state.phase === "move" ? state.moveDuration : state.playDuration;

    if (!state.isRunning) {
      if (state.remainingMs != null) {
        return Math.ceil(state.remainingMs / 1000);
      }
      return duration;
    }

    if (!state.phaseStartedAt) return duration;

    const elapsed = Math.floor((now - state.phaseStartedAt) / 1000);

    return Math.max(0, duration - elapsed);
  };

  const remaining = getRemaining();

  const sessionRemainingMs = computeRemainingSessionMs(now);
  const projectedEnd = sessionRemainingMs ? now + sessionRemainingMs : now;
  // A Swiss timer waiting for the draw has no projected end: the next round
  // starts whenever the director accepts it.
  const projectedEndDate =
    state.phase === "awaitingDraw" ? null : new Date(projectedEnd);
  // During a break: when the next round's play starts (after the move that
  // follows a Swiss break). It assumes a Swiss draw is accepted in time.
  const nextRoundStartDate =
    state.phase === "break"
      ? new Date(now + remaining * 1000 + moveAfterBreakMs)
      : null;

  const title =
    state.phase === "finished"
      ? // No title: the display's panel says "Session complete".
        ""
      : state.phase === "break"
        ? "Break"
        : state.phase === "awaitingDraw"
          ? // No title: the waiting panel's own message says it all.
            ""
          : state.phase === "move"
            ? // A move only ever leads INTO the next round, so this is always
              // round ≥ 2 — round 1 begins in play with no preceding move.
              `Move for Round ${state.round}`
            : // play, or the configured-but-not-started (`null`) phase the
              // display briefly holds at the very start: show the round label
              // rather than defaulting to "Move for Round 1".
              `Round ${state.round} of ${state.totalRounds}`;

  return {
    remaining,
    phase: state.phase,
    round: state.round,
    title,
    isRunning: state.isRunning,
    projectedEndDate,
    nextRoundStartDate,
    warningSeconds: getWarningSeconds(state),
    pausedByRestart: state.pausedByRestart === true,
  };
}
