import { describe, it, expect, vi, afterEach } from "vitest";
import { deriveTimerView } from "./timer-derived";
import { BridgeTimerEngine } from "./bridge-timer-engine";
import {
  buildConfiguredTimerState,
  type TimerState,
} from "@/modules/timer/timer-state";

function makeState(overrides: Partial<TimerState> = {}): TimerState {
  return {
    version: 1,
    phase: "play",
    board: 2,
    round: 3,
    boardsPerRound: 4,
    totalRounds: 7,
    playDuration: 420,
    moveDuration: 60,
    isRunning: false,
    phaseStartedAt: null,
    remainingMs: null,
    ...overrides,
  };
}

describe("deriveTimerView", () => {
  it("returns defaults when state is null", () => {
    const result = deriveTimerView(null, Date.now());
    expect(result.remaining).toBe(0);
    expect(result.phase).toBeNull();
    expect(result.round).toBeNull();
    expect(result.title).toBe("Connecting…");
    expect(result.isRunning).toBe(false);
    expect(result.pausedByRestart).toBe(false);
  });

  it("reports whether a restart paused the timer", () => {
    const now = Date.now();
    expect(deriveTimerView(makeState(), now).pausedByRestart).toBe(false);
    expect(
      deriveTimerView(makeState({ remainingMs: 0, pausedByRestart: true }), now)
        .pausedByRestart,
    ).toBe(true);
  });

  it("returns full play duration when not running and no remainingMs", () => {
    const state = makeState();
    const result = deriveTimerView(state, Date.now());
    expect(result.remaining).toBe(420);
  });

  it("returns remaining seconds from remainingMs when paused", () => {
    const state = makeState({ remainingMs: 150_000 });
    const result = deriveTimerView(state, Date.now());
    expect(result.remaining).toBe(150); // ceil(150000/1000)
  });

  it("computes remaining from elapsed time when running", () => {
    const now = 1000000;
    const state = makeState({
      isRunning: true,
      phaseStartedAt: now - 60_000,
      playDuration: 420,
    });
    const result = deriveTimerView(state, now);
    expect(result.remaining).toBe(360); // 420 - 60
  });

  it("never returns negative remaining", () => {
    const now = 1000000;
    const state = makeState({
      isRunning: true,
      phaseStartedAt: now - 500_000,
      playDuration: 420,
    });
    const result = deriveTimerView(state, now);
    expect(result.remaining).toBe(0);
  });

  it("uses moveDuration in move phase", () => {
    const state = makeState({ phase: "move", moveDuration: 60 });
    const result = deriveTimerView(state, Date.now());
    expect(result.remaining).toBe(60);
  });

  it("returns 0 remaining in finished phase", () => {
    const state = makeState({ phase: "finished" });
    const result = deriveTimerView(state, Date.now());
    expect(result.remaining).toBe(0);
  });

  describe("title", () => {
    it("shows round info during play", () => {
      const state = makeState({ phase: "play", round: 3, totalRounds: 7 });
      const result = deriveTimerView(state, Date.now());
      expect(result.title).toBe("Round 3 of 7");
    });

    it("shows move info during move", () => {
      const state = makeState({ phase: "move", round: 3 });
      const result = deriveTimerView(state, Date.now());
      expect(result.title).toBe("Move for Round 3");
    });

    it("shows the round label (not 'Move for Round 1') at the start before the clock is running", () => {
      // The display briefly holds the configured-but-not-started state (phase
      // null) at the very start of round 1. It must not fall through to the
      // move label — the players are seated and about to play round 1.
      const state = makeState({ phase: null, round: 1, totalRounds: 7 });
      const result = deriveTimerView(state, Date.now());
      expect(result.title).toBe("Round 1 of 7");
      expect(result.title).not.toBe("Move for Round 1");
    });

    it("shows session complete when finished", () => {
      const state = makeState({ phase: "finished" });
      const result = deriveTimerView(state, Date.now());
      // The display's panel carries the message, so there is no title.
      expect(result.title).toBe("");
    });
  });

  describe("projectedEndDate", () => {
    it("projects end time based on remaining session time", () => {
      const now = 1_700_000_000_000;
      const state = makeState({
        phase: "play",
        round: 1,
        totalRounds: 2,
        playDuration: 420,
        moveDuration: 60,
        isRunning: false,
      });
      const result = deriveTimerView(state, now);
      // remaining: full play (420s) + 1 future round of play (420s) + 1 move (60s)
      // = 420000 + 420000 + 60000 = 900000ms
      expect(result.projectedEndDate!.getTime()).toBeGreaterThan(now);
    });

    it("projects the full session before the game is started (phase null)", () => {
      // A configured-but-not-started timer (phase null) must still project the
      // whole session, not collapse to the current time.
      const now = 1_700_000_000_000;
      const state = makeState({
        phase: null,
        round: 1,
        totalRounds: 2,
        playDuration: 420,
        moveDuration: 60,
        isRunning: false,
        remainingMs: null,
      });
      const result = deriveTimerView(state, now);
      // Two rounds of play (2 * 420s) + one move (60s) = 900s ahead of now.
      expect(result.projectedEndDate!.getTime()).toBe(now + 900_000);
    });
  });
});

describe("deriveTimerView - breaks and warning", () => {
  it("returns the configured warning threshold", () => {
    const state = makeState({ warningSeconds: 30 });
    expect(deriveTimerView(state, Date.now()).warningSeconds).toBe(30);
  });

  it("defaults the warning threshold to 60 when absent", () => {
    const state = makeState({ warningSeconds: undefined });
    expect(deriveTimerView(state, Date.now()).warningSeconds).toBe(60);
  });

  it("shows Break title and break remaining in a break phase", () => {
    const state = makeState({
      phase: "break",
      round: 2,
      breakDurationMs: 300_000,
      remainingMs: 300_000,
      isRunning: false,
    });
    const result = deriveTimerView(state, Date.now());
    expect(result.title).toBe("Break");
    expect(result.remaining).toBe(300);
  });

  it("computes break remaining from elapsed time when the break is running", () => {
    const now = 2_000_000;
    const state = makeState({
      phase: "break",
      round: 2,
      isRunning: true,
      phaseStartedAt: now - 60_000,
      remainingMs: 300_000,
    });
    const result = deriveTimerView(state, now);
    // 300s break, 60s elapsed -> 240s remaining.
    expect(result.remaining).toBe(240);
  });

  it("falls back to remainingMs for a running break with no phaseStartedAt", () => {
    const state = makeState({
      phase: "break",
      round: 2,
      isRunning: true,
      phaseStartedAt: null,
      remainingMs: 180_000,
    });
    const result = deriveTimerView(state, Date.now());
    expect(result.remaining).toBe(180);
  });

  it("projects the session end from a move phase (move/break session branch)", () => {
    const now = 1_700_000_000_000;
    const state = makeState({
      phase: "move",
      round: 1,
      totalRounds: 2,
      playDuration: 420,
      moveDuration: 60,
      isRunning: false,
    });
    const result = deriveTimerView(state, now);
    // move branch: current move (60s) + play for round 1 (420s) +
    // gap after round 1 (60s) + play for round 2 (420s) = 960s.
    expect(result.projectedEndDate!.getTime()).toBe(now + 960_000);
  });

  it("projects the session end from a running move phase", () => {
    const now = 1_700_000_000_000;
    const state = makeState({
      phase: "move",
      round: 2,
      totalRounds: 2,
      playDuration: 420,
      moveDuration: 60,
      isRunning: true,
      phaseStartedAt: now - 30_000,
    });
    const result = deriveTimerView(state, now);
    // running move: 30s left of move + play for round 2 (420s) = 450s
    // (round === totalRounds so the loop does not add further rounds).
    expect(result.projectedEndDate!.getTime()).toBe(now + 450_000);
  });

  it("projects the full session for a configured-but-not-started (null) phase", () => {
    const now = 1_700_000_000_000;
    // A configured-but-not-started timer (phase null) is about to begin its
    // current round in play, so the projected end must cover the whole session
    // from here — not collapse to the current time.
    const state = makeState({
      phase: null,
      round: 3,
      totalRounds: 7,
      playDuration: 420,
      moveDuration: 60,
      isRunning: false,
      remainingMs: null,
    });
    const result = deriveTimerView(state, now);
    // Walk from round 3: play(420) + for rounds 3..6 a move(60) + play(420)
    // each = 420 + 4 * 480 = 2340s ahead of now.
    expect(result.projectedEndDate!.getTime()).toBe(now + 2_340_000);
  });

  it("treats a paused break with no remainingMs as zero remaining", () => {
    const state = makeState({
      phase: "break",
      round: 2,
      isRunning: false,
      remainingMs: null,
    });
    expect(deriveTimerView(state, Date.now()).remaining).toBe(0);
  });

  it("treats a running break (no phaseStartedAt, no remainingMs) as zero remaining", () => {
    const state = makeState({
      phase: "break",
      round: 2,
      isRunning: true,
      phaseStartedAt: null,
      remainingMs: null,
    });
    expect(deriveTimerView(state, Date.now()).remaining).toBe(0);
  });

  it("treats a running break with elapsed time but no length as zero remaining", () => {
    const now = 2_000_000;
    const state = makeState({
      phase: "break",
      round: 2,
      isRunning: true,
      phaseStartedAt: now - 10_000,
      remainingMs: null,
      breakDurationMs: null,
    });
    // With no break length at all the duration falls back to 0.
    expect(deriveTimerView(state, now).remaining).toBe(0);
  });

  it("times a running break from breakDurationMs, as the engine leaves it", () => {
    // The engine clears remainingMs while any phase runs and keeps the
    // break's length in breakDurationMs.
    const now = 2_000_000;
    const state = makeState({
      phase: "break",
      round: 2,
      totalRounds: 3,
      playDuration: 1200,
      moveDuration: 60,
      isRunning: true,
      phaseStartedAt: now - 60_000,
      remainingMs: null,
      breakDurationMs: 900_000,
    });
    const result = deriveTimerView(state, now);
    // 15 min break, 1 min in -> 14 min left.
    expect(result.remaining).toBe(840);
    // 14 min of break + round 2 play (20) + move (1) + round 3 play (20).
    expect(result.projectedEndDate!.getTime()).toBe(now + 55 * 60_000);
  });

  it("times a running break with no phaseStartedAt from breakDurationMs", () => {
    const state = makeState({
      phase: "break",
      round: 2,
      isRunning: true,
      phaseStartedAt: null,
      remainingMs: null,
      breakDurationMs: 600_000,
    });
    expect(deriveTimerView(state, Date.now()).remaining).toBe(600);
  });

  it("returns the full duration for a running play phase with no phaseStartedAt", () => {
    const state = makeState({
      phase: "play",
      isRunning: true,
      phaseStartedAt: null,
      playDuration: 420,
    });
    expect(deriveTimerView(state, Date.now()).remaining).toBe(420);
  });

  it("includes break time in the projected session end", () => {
    const now = 1_700_000_000_000;
    const withoutBreak = makeState({
      phase: "play",
      round: 1,
      totalRounds: 2,
      playDuration: 420,
      moveDuration: 60,
      breaks: [],
      isRunning: false,
    });
    const withBreak = makeState({
      phase: "play",
      round: 1,
      totalRounds: 2,
      playDuration: 420,
      moveDuration: 60,
      // 10 min break after round 1 replaces the 60s move (net +540s).
      breaks: [{ afterRound: 1, mode: "duration", durationSeconds: 600 }],
      isRunning: false,
    });

    const endNoBreak = deriveTimerView(
      withoutBreak,
      now,
    ).projectedEndDate!.getTime();
    const endWithBreak = deriveTimerView(
      withBreak,
      now,
    ).projectedEndDate!.getTime();

    // Break (600s) replaces move (60s): projected end pushed out by 540s.
    expect(endWithBreak - endNoBreak).toBe(540_000);
  });
});

describe("deriveTimerView — Swiss awaitingDraw", () => {
  it("shows the waiting title with no countdown or projected end", () => {
    const state = makeState({
      phase: "awaitingDraw",
      round: 3,
      requiresDrawBetweenRounds: true,
    });
    const now = Date.now();
    const result = deriveTimerView(state, now);

    expect(result.phase).toBe("awaitingDraw");
    expect(result.title).toBe("");
    expect(result.remaining).toBe(0);
    // No projected session end while the next round waits for its draw.
    expect(result.projectedEndDate).toBeNull();
    expect(result.nextRoundStartDate).toBeNull();
  });
});

describe("deriveTimerView — Swiss session end and next round", () => {
  const now = Date.UTC(2027, 0, 1, 19, 0);
  const minutes = (n: number) => n * 60_000;
  // Three 42-minute rounds, 5-minute moves, a 20-minute break after round 1.
  const swiss = (overrides: Partial<TimerState> = {}) =>
    makeState({
      requiresDrawBetweenRounds: true,
      drawnRound: 1,
      round: 1,
      totalRounds: 3,
      playDuration: 42 * 60,
      moveDuration: 5 * 60,
      breaks: [{ afterRound: 1, mode: "duration", durationSeconds: 20 * 60 }],
      isRunning: true,
      phaseStartedAt: now,
      ...overrides,
    });

  it("counts the move after a break from the start of play", () => {
    // play 42 + break 20 + move 5 + play 42 + move 5 + play 42 = 156 minutes.
    const result = deriveTimerView(swiss(), now);
    expect(result.projectedEndDate!.getTime()).toBe(now + minutes(156));
    expect(result.nextRoundStartDate).toBeNull();
  });

  it("counts the move after a break from inside the break", () => {
    // The engine holds the next round's number during the break.
    const state = swiss({
      phase: "break",
      round: 2,
      drawnRound: 2,
      breakDurationMs: minutes(20),
    });
    const result = deriveTimerView(state, now);
    // break 20 + move 5 + play 42 + move 5 + play 42 = 114 minutes.
    expect(result.projectedEndDate!.getTime()).toBe(now + minutes(114));
    // The next round starts after the break and its move.
    expect(result.nextRoundStartDate!.getTime()).toBe(now + minutes(25));
  });

  it("counts the move after a resume-time break", () => {
    // The break ends at 20:02 whatever the play's end, then the move follows.
    const state = swiss({
      breaks: [
        { afterRound: 1, mode: "resumeTime", resumeAtMs: now + minutes(62) },
      ],
    });
    const result = deriveTimerView(state, now);
    // play 42 + break 20 + move 5 + play 42 + move 5 + play 42.
    expect(result.projectedEndDate!.getTime()).toBe(now + minutes(156));
  });

  it("times a paused Swiss break's next round from what is left of it", () => {
    const state = swiss({
      phase: "break",
      round: 2,
      isRunning: false,
      phaseStartedAt: null,
      remainingMs: minutes(8),
      breakDurationMs: minutes(20),
    });
    const result = deriveTimerView(state, now);
    expect(result.nextRoundStartDate!.getTime()).toBe(now + minutes(13));
  });

  it("keeps a move between Swiss rounds that have no break", () => {
    const result = deriveTimerView(swiss({ breaks: [] }), now);
    // play 42 + (move 5 + play 42) * 2 = 136 minutes.
    expect(result.projectedEndDate!.getTime()).toBe(now + minutes(136));
  });

  it("still lets a break replace the move in an ordinary event", () => {
    const state = swiss({
      requiresDrawBetweenRounds: false,
      phase: "break",
      round: 2,
      breakDurationMs: minutes(20),
    });
    const result = deriveTimerView(state, now);
    // break 20 + play 42 + move 5 + play 42 = 109 minutes.
    expect(result.projectedEndDate!.getTime()).toBe(now + minutes(109));
    // The next round starts when the break ends.
    expect(result.nextRoundStartDate!.getTime()).toBe(now + minutes(20));
  });

  it("has no next-round start outside a break", () => {
    const state = swiss({ phase: "move", round: 2, drawnRound: 2 });
    expect(deriveTimerView(state, now).nextRoundStartDate).toBeNull();
  });
});

describe("deriveTimerView - with the real engine", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts down a running break the engine entered", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2024-01-01T12:00:00Z"));
    // A started game's engine begins in play (see createEngine).
    const engine = new BridgeTimerEngine({
      ...buildConfiguredTimerState({
        boardsPerRound: 3,
        totalRounds: 3,
        playDuration: 1200,
        moveDuration: 60,
        timingMode: "perRound",
        warningSeconds: 60,
        breaks: [{ afterRound: 1, mode: "duration", durationSeconds: 900 }],
      }),
      phase: "play",
    });
    engine.start();
    engine.nextPhase(); // round 1 ends: the 15-minute break starts running
    vi.advanceTimersByTime(60_000);

    const view = deriveTimerView(engine.getState(), Date.now());
    expect(view.phase).toBe("break");
    expect(view.remaining).toBe(engine.getRemainingMs() / 1000);
    expect(view.remaining).toBe(840);
  });
});
