import { TimerState } from "@/modules/timer/timer-state";
import {
  gapPhaseAfterRound,
  resolveBreakDurationMs,
} from "@/modules/timer/breaks";

export class BridgeTimerEngine {
  private readonly state: TimerState;

  constructor(initial: TimerState) {
    this.state = initial;
  }

  getState(): TimerState {
    return { ...this.state };
  }

  // --- Shared low-level state mutations ---------------------------------
  //
  // Every phase transition manipulates the same four runtime fields
  // (isRunning / phaseStartedAt / remainingMs / breakDurationMs). Centralising
  // them here keeps each transition method describing *what* it does rather
  // than re-implementing the field bookkeeping by hand.

  /**
   * Clear the runtime fields to the "paused, not yet started" baseline. When
   * `clearBreakDuration` is true the frozen break length is dropped too (used
   * whenever we leave, or step away from, a break phase).
   */
  private clearRuntimeFields(clearBreakDuration = true) {
    delete this.state.pausedByRestart;
    this.state.isRunning = false;
    this.state.phaseStartedAt = null;
    this.state.remainingMs = null;
    if (clearBreakDuration) {
      this.state.breakDurationMs = null;
    }
  }

  /**
   * Back-date `phaseStartedAt` so that a running countdown reports exactly
   * `remainingMs` against the current phase duration. This is the "pretend we
   * started earlier" trick, shared by start/adjust/config so the arithmetic
   * lives in one place.
   */
  private reanchorTo(remainingMs: number) {
    delete this.state.pausedByRestart;
    this.state.remainingMs = null;
    this.state.phaseStartedAt =
      Date.now() - (this.getPhaseDurationMs() - remainingMs);
  }

  /**
   * Resolve the break duration (ms) for the gap after `afterRound`, or null
   * when that gap is not a break. `priorPlayEndMs` is the wall-clock time the
   * preceding play ended (governs resume-time breaks); defaults to now.
   */
  private breakDurationAfter(
    afterRound: number,
    priorPlayEndMs = Date.now(),
  ): number | null {
    const gap = gapPhaseAfterRound(this.state, afterRound);
    return gap.kind === "break"
      ? resolveBreakDurationMs(gap.config, priorPlayEndMs)
      : null;
  }

  /**
   * Duration (ms) of the current phase. For a break, this is the resolved
   * break duration frozen when the break was entered (stored in
   * `breakDurationMs`); if that is somehow absent we fall back to 0 so a break
   * never runs on the play/move duration by accident.
   */
  private getPhaseDurationMs() {
    if (this.state.phase === "break") {
      return this.state.breakDurationMs ?? 0;
    }

    // `awaitingDraw` is open-ended (no countdown) — it has no duration.
    if (this.state.phase === "awaitingDraw") {
      return 0;
    }

    return (
      (this.state.phase === "move"
        ? this.state.moveDuration
        : this.state.playDuration) * 1000
    );
  }

  /**
   * Current remaining time.
   */
  getRemainingMs(now = Date.now()) {
    if (!this.state.isRunning) {
      return this.state.remainingMs ?? this.getPhaseDurationMs();
    }

    if (!this.state.phaseStartedAt) {
      return this.getPhaseDurationMs();
    }

    const elapsed = now - this.state.phaseStartedAt;

    return Math.max(0, this.getPhaseDurationMs() - elapsed);
  }

  /**
   * Start from beginning OR resume from pause.
   */
  start() {
    if (this.state.phase === "finished") {
      return;
    }

    if (this.state.isRunning) {
      return;
    }

    const remaining = this.state.remainingMs ?? this.getPhaseDurationMs();

    this.state.isRunning = true;
    this.reanchorTo(remaining);
  }

  pause() {
    if (!this.state.isRunning) {
      return;
    }

    this.state.remainingMs = this.getRemainingMs();

    this.state.isRunning = false;
    this.state.phaseStartedAt = null;
  }

  /**
   * Pause a running timer whose phase ran out while the Bridge Box was
   * restarting, and flag why, so the director sees it and resumes when the
   * room is ready. Resuming from 0:00 then moves straight on to the next
   * phase.
   */
  pauseAfterRestart() {
    this.pause();
    this.state.pausedByRestart = true;
  }

  /**
   * Enter a break as the gap after the current round. Freezes the resolved
   * break duration into `breakDurationMs`/`remainingMs`. `priorPlayEndMs` is
   * the wall-clock time (ms since epoch) at which the preceding play segment
   * ended — used to derive the length of resume-time breaks. Defaults to now.
   */
  /* v8 ignore next -- the sole caller (nextPhase) always passes priorPlayEndMs, so the Date.now() default is never evaluated */
  private enterBreak(afterRound: number, priorPlayEndMs = Date.now()) {
    // Caller must have confirmed a break exists after this round, so the gap is
    // always a break here; the `?? 0` arm is defensive only.
    const durationMs =
      this.breakDurationAfter(afterRound, priorPlayEndMs) ??
      /* v8 ignore next -- enterBreak is only called after nextPhase confirms a break */ 0;

    this.state.phase = "break";
    this.state.round += 1;

    this.clearRuntimeFields();
    this.state.breakDurationMs = durationMs;
    this.state.remainingMs = durationMs;
  }

  /** Transition into the play phase of the round already advanced to. */
  private enterPlay() {
    this.state.phase = "play";
    this.clearRuntimeFields();
  }

  /**
   * Enter the open-ended `awaitingDraw` phase of a Swiss event: round
   * `lastPlayed` is over and the next round has not been drawn. The timer stops
   * at 00:00 (not running, no remaining time) and waits for the director to
   * accept the next round's draw ({@link acceptDraw}). `round` is the round
   * last played, so the round waited for is `round + 1`.
   */
  private enterAwaitingDraw(lastPlayed: number) {
    this.state.phase = "awaitingDraw";
    this.state.round = lastPlayed;
    this.clearRuntimeFields();
  }

  /** Whether the director has accepted the draw for `round` (Swiss). */
  private isDrawn(round: number): boolean {
    return (this.state.drawnRound ?? 0) >= round;
  }

  /**
   * Enter round `round`'s move countdown (Swiss): its draw is accepted, so the
   * pairs go to their new tables. Keeps running when `running`.
   */
  private enterMove(round: number, running: boolean) {
    this.state.round = round;
    this.state.phase = "move";
    this.clearRuntimeFields();
    if (running) this.start();
  }

  /**
   * The director accepted the draw for Swiss round `round`. The fact is
   * recorded (`drawnRound`) and saved with the rest of the state, so it
   * survives a restart. It never interrupts a countdown:
   *
   * - waiting for this round (`awaitingDraw` after round `round - 1`), or
   *   finished one round short (the event was lengthened after it ended): its
   *   move countdown starts now;
   * - in the break before it, or still in an earlier phase: only recorded; the
   *   countdown carries on and, when it ends, moves straight into the round's
   *   move countdown instead of waiting ({@link nextPhase});
   * - already recorded (a repeated acceptance): nothing.
   *
   * Returns what it did: `"started"` (the caller re-arms the schedule),
   * `"recorded"` (save and announce, the schedule stays) or `"unchanged"`.
   */
  acceptDraw(round: number): "started" | "recorded" | "unchanged" {
    if (this.isDrawn(round)) return "unchanged";
    this.state.drawnRound = round;
    const { phase } = this.state;
    const waitingForIt =
      (phase === "awaitingDraw" || phase === "finished") &&
      this.state.round + 1 === round;
    if (!waitingForIt) return "recorded";
    this.enterMove(round, true);
    return "started";
  }

  /**
   * The Swiss event's configured round count changed to `totalRounds` (the
   * section movement, the authority). A timer waiting for a draw, or in the
   * break before a round, that the event no longer has is finished: no draw
   * can come. Anything else keeps its countdown; a finished timer stays
   * finished until the director accepts another draw. Returns true when the
   * timer finished here.
   */
  applyRoundCount(totalRounds: number): boolean {
    this.state.totalRounds = totalRounds;
    if (!this.state.requiresDrawBetweenRounds) return false;
    const { phase, round } = this.state;
    const waitingRound =
      phase === "awaitingDraw" ? round + 1 : phase === "break" ? round : null;
    if (waitingRound === null || waitingRound <= totalRounds) return false;
    this.state.round = waitingRound - 1;
    this.finish();
    return true;
  }

  /** Transition into the terminal finished phase. */
  private finish() {
    this.state.phase = "finished";
    this.clearRuntimeFields(false);
  }

  nextPhase() {
    // Only a round in play, a move or a break has a next phase. A timer not
    // yet started (null), waiting for a Swiss draw (acceptDraw moves it on) or
    // finished stays where it is.
    const { phase } = this.state;
    if (phase === null || phase === "awaitingDraw" || phase === "finished") {
      return;
    }
    const shouldContinue = this.state.isRunning;
    const priorPlayEndMs = Date.now();

    if (this.state.requiresDrawBetweenRounds) {
      this.nextSwissPhase(shouldContinue, priorPlayEndMs);
      return;
    }

    if (this.state.phase === "move" || this.state.phase === "break") {
      // Gap phase (move or break) always leads into the play phase for the
      // round we already advanced to when the gap was entered.
      this.enterPlay();

      if (shouldContinue) {
        this.start();
      }
      return;
    }

    // phase === "play"
    if (this.state.round >= this.state.totalRounds) {
      this.finish();
      return;
    }

    // A break scheduled after the current round replaces the move gap.
    if (this.breakDurationAfter(this.state.round) != null) {
      this.enterBreak(this.state.round, priorPlayEndMs);

      if (shouldContinue) {
        this.start();
      }
      return;
    }

    this.state.round += 1;
    this.state.phase = "move";
    this.clearRuntimeFields();

    if (shouldContinue) {
      this.start();
    }
  }

  /**
   * The Swiss rhythm (the next round is drawn by the director):
   *
   * - move → play of the same round;
   * - play of the final round (`round >= totalRounds`) → finished: no break
   *   and no wait, even if a break is configured after it;
   * - play of an earlier round → the break configured after it, if any;
   *   otherwise the next round's move if its draw is already accepted, or
   *   `awaitingDraw` if not;
   * - break (before round `round`) → that round's move if its draw is
   *   accepted, or `awaitingDraw` if not.
   */
  private nextSwissPhase(shouldContinue: boolean, priorPlayEndMs: number) {
    const { phase, round } = this.state;
    if (phase === "move") {
      this.enterPlay();
      if (shouldContinue) this.start();
      return;
    }
    if (phase === "break") {
      if (this.isDrawn(round)) this.enterMove(round, shouldContinue);
      else this.enterAwaitingDraw(round - 1);
      return;
    }
    // phase === "play"
    if (round >= this.state.totalRounds) {
      this.finish();
      return;
    }
    if (this.breakDurationAfter(round) != null) {
      this.enterBreak(round, priorPlayEndMs);
      if (shouldContinue) this.start();
      return;
    }
    if (this.isDrawn(round + 1)) this.enterMove(round + 1, shouldContinue);
    else this.enterAwaitingDraw(round);
  }

  /**
   * Restart the current phase from its full duration, leaving it paused. Used
   * as the first press of "Previous".
   */
  restartPhase() {
    if (this.state.phase === "finished") {
      return;
    }

    this.state.isRunning = false;
    this.state.phaseStartedAt = null;

    if (this.state.phase === "break") {
      // Recompute the break length as if the preceding play had just ended.
      const durationMs = this.breakDurationAfter(this.state.round - 1) ?? 0;
      this.state.breakDurationMs = durationMs;
      this.state.remainingMs = durationMs;
      return;
    }

    this.state.remainingMs =
      (this.state.phase === "move"
        ? this.state.moveDuration
        : this.state.playDuration) * 1000;
  }

  /**
   * Step back to the phase preceding the current one, restarted and paused.
   * The gap before a play phase is the break/move after the previous round;
   * the phase before a gap is the play of the previous round.
   */
  previousPhase() {
    const shouldContinue = this.state.isRunning;
    this.clearRuntimeFields(false);

    this.stepToPreviousPhase();

    // Every branch above leaves the target phase set up and paused; resume it
    // only if the timer was running when we stepped back.
    if (shouldContinue) this.start();
  }

  /**
   * Set state to the phase preceding the current one (paused). Split out from
   * {@link previousPhase} so the "resume if it was running" tail lives in one
   * place rather than being repeated in every branch.
   */
  private stepToPreviousPhase() {
    if (this.state.phase === "finished") {
      // Step back into the final round's play.
      this.state.phase = "play";
      this.state.breakDurationMs = null;
      this.restartPhase();
      return;
    }

    if (this.state.phase === "awaitingDraw") {
      // `awaitingDraw` sits after the just-played round's play (the round has
      // not advanced yet). Step back into that round's play, restarted.
      this.state.phase = "play";
      this.state.breakDurationMs = null;
      this.restartPhase();
      return;
    }

    if (this.state.phase === "move" || this.state.phase === "break") {
      // The gap follows the previous round's play. Step back to that play,
      // decrementing round to that previous round.
      this.state.round = Math.max(1, this.state.round - 1);
      this.state.phase = "play";
      this.state.breakDurationMs = null;
      this.restartPhase();
      return;
    }

    // phase === "play"
    if (this.state.round <= 1) {
      // Already at the first play; just restart it.
      this.restartPhase();
      return;
    }

    // Step back into the gap (break or move) that precedes this play. That gap
    // is the one after the previous round.
    const breakDurationMs = this.breakDurationAfter(this.state.round - 1);

    if (breakDurationMs != null) {
      this.state.phase = "break";
      this.state.breakDurationMs = breakDurationMs;
      this.state.remainingMs = breakDurationMs;
    } else {
      this.state.phase = "move";
      this.state.breakDurationMs = null;
      this.state.remainingMs = this.state.moveDuration * 1000;
    }
  }

  /**
   * Adjust the remaining time of the current phase by `deltaMs` (may be
   * negative). When `applyToFutureSameType` is true and the current phase is a
   * play or move phase, the corresponding stored duration is adjusted too so
   * all subsequent phases of that same type inherit the change. Phases that
   * have already elapsed are never touched (only the stored duration, which
   * governs future phases, changes).
   */
  adjustTime(deltaMs: number, applyToFutureSameType = false) {
    if (
      this.state.phase === "finished" ||
      this.state.phase === "awaitingDraw" ||
      this.state.phase == null
    ) {
      return;
    }

    // Adjusting is the director acting on the timer, so it clears the
    // "paused after a restart" notice as resuming or moving phase does.
    delete this.state.pausedByRestart;

    // Adjust the current phase's remaining time.
    const currentRemaining = this.getRemainingMs();
    const newRemaining = Math.max(0, currentRemaining + deltaMs);

    if (this.state.phase === "break") {
      // A break's phase duration IS its (dynamic) length, so grow/shrink it by
      // the same delta and keep remaining consistent.
      const newBreakDuration = Math.max(
        0,
        (this.state.breakDurationMs ?? 0) + deltaMs,
      );
      this.state.breakDurationMs = newBreakDuration;
      if (this.state.isRunning) {
        this.reanchorTo(newRemaining);
      } else {
        this.state.remainingMs = newRemaining;
      }
      return;
    }

    if (!this.state.isRunning) {
      this.state.remainingMs = newRemaining;
    }

    if (applyToFutureSameType && this.state.phase === "play") {
      this.state.playDuration = Math.max(
        0,
        this.state.playDuration + Math.round(deltaMs / 1000),
      );
    } else if (applyToFutureSameType && this.state.phase === "move") {
      this.state.moveDuration = Math.max(
        0,
        this.state.moveDuration + Math.round(deltaMs / 1000),
      );
    }

    if (this.state.isRunning) {
      // Re-anchor against the (possibly changed) phase duration so the running
      // remaining equals newRemaining.
      this.reanchorTo(newRemaining);
    }
  }
}
