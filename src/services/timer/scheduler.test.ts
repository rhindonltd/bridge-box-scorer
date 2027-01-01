import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
const mockLog = vi.hoisted(() => ({
  error: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
}));
vi.mock("@/lib/log", () => ({
  logger: mockLog,
  childLogger: () => mockLog,
}));

import { scheduleGame, cancelGameSchedule } from "./scheduler";
import { clearEngine, getAllEngines } from "./engine-store";
import { BridgeTimerEngine } from "@/modules/timer/bridge-timer-engine";
import type { TimerState } from "@/modules/timer/timer-state";

/**
 * Schedule `engine` as its section's live engine: register it in the engine
 * store, as production code does before scheduling, then arm it.
 */
function arm(
  gameId: string,
  section: string,
  engine: BridgeTimerEngine,
  deps: Parameters<typeof scheduleGame>[3],
) {
  getAllEngines().set(`${gameId}:${section}`, engine);
  scheduleGame(gameId, section, engine, deps);
}
function makeEngine(overrides: Partial<TimerState> = {}): BridgeTimerEngine {
  const state: TimerState = {
    version: 1,
    phase: "play",
    board: 1,
    round: 1,
    boardsPerRound: 3,
    totalRounds: 4,
    playDuration: 10,
    moveDuration: 5,
    isRunning: true,
    phaseStartedAt: Date.now(),
    remainingMs: null,
    ...overrides,
  };
  return new BridgeTimerEngine(state);
}

describe("scheduleGame", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getAllEngines().clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sets a timeout that calls nextPhase when it fires", async () => {
    const engine = makeEngine({
      playDuration: 2,
      isRunning: true,
      phaseStartedAt: Date.now(),
    });
    const deps = {
      updateTimerState: vi.fn().mockResolvedValue(undefined),
      broadcast: vi.fn(),
    };

    arm("g1", "A", engine, deps);

    // Advance past the delay (remaining + 1000ms)
    await vi.advanceTimersByTimeAsync(4000);

    expect(deps.updateTimerState).toHaveBeenCalledWith(
      "g1",
      "A",
      expect.any(Object),
    );
    expect(deps.broadcast).toHaveBeenCalledWith("g1", "A", expect.any(Object));
  });

  it("does not schedule if engine is not running", () => {
    const engine = makeEngine({
      isRunning: false,
      phaseStartedAt: null,
      remainingMs: 5000,
    });
    const deps = {
      updateTimerState: vi.fn().mockResolvedValue(undefined),
      broadcast: vi.fn(),
    };

    arm("g1", "A", engine, deps);

    vi.advanceTimersByTime(10000);

    expect(deps.updateTimerState).not.toHaveBeenCalled();
  });

  it("does not schedule if phase is finished", () => {
    const engine = makeEngine({ phase: "finished", isRunning: false });
    const deps = {
      updateTimerState: vi.fn().mockResolvedValue(undefined),
      broadcast: vi.fn(),
    };

    arm("g1", "A", engine, deps);

    vi.advanceTimersByTime(100000);

    expect(deps.updateTimerState).not.toHaveBeenCalled();
  });

  it("does not schedule if phase is finished even when isRunning is true", () => {
    const engine = makeEngine({
      phase: "finished",
      isRunning: true,
      phaseStartedAt: Date.now(),
    });
    const deps = {
      updateTimerState: vi.fn().mockResolvedValue(undefined),
      broadcast: vi.fn(),
    };

    arm("g1", "A", engine, deps);

    vi.advanceTimersByTime(100000);

    expect(deps.updateTimerState).not.toHaveBeenCalled();
  });

  it("cancels a previous schedule when called again for same game+section", async () => {
    const engine = makeEngine({
      playDuration: 10,
      isRunning: true,
      phaseStartedAt: Date.now(),
    });
    const deps = {
      updateTimerState: vi.fn().mockResolvedValue(undefined),
      broadcast: vi.fn(),
    };

    arm("g2", "A", engine, deps);

    // Schedule again (should cancel previous)
    const engine2 = makeEngine({
      playDuration: 5,
      isRunning: true,
      phaseStartedAt: Date.now(),
    });
    arm("g2", "A", engine2, deps);

    // Advance enough for second but not first
    await vi.advanceTimersByTimeAsync(7000);

    // Should have been called from the second schedule
    expect(deps.updateTimerState).toHaveBeenCalled();
  });

  it("catches a rejecting updateTimerState in the fired timeout and does not reschedule", async () => {
    mockLog.error.mockClear();
    const engine = makeEngine({
      playDuration: 2,
      isRunning: true,
      phaseStartedAt: Date.now(),
    });
    const deps = {
      updateTimerState: vi.fn().mockRejectedValue(new Error("db write failed")),
      broadcast: vi.fn(),
    };

    arm("g-fail", "A", engine, deps);

    // Firing the transition rejects inside the async callback. It must be
    // caught (no unhandled rejection propagating out of advancing timers) and
    // logged.
    await vi.advanceTimersByTimeAsync(4000);

    expect(deps.updateTimerState).toHaveBeenCalledTimes(1);
    // Broadcast never runs because the update rejected first.
    expect(deps.broadcast).not.toHaveBeenCalled();
    expect(mockLog.error).toHaveBeenCalled();

    // The failed section's schedule was cleared, so advancing further does not
    // fire another transition.
    deps.updateTimerState.mockResolvedValue(undefined);
    await vi.advanceTimersByTimeAsync(10000);
    expect(deps.updateTimerState).toHaveBeenCalledTimes(1);
  });

  it("leaves a timer cleared during a failed transition cleared, and tells nobody", async () => {
    const engine = makeEngine({ playDuration: 2 });
    const deps = {
      // The movement changed (the timer was cleared) while the save failed.
      updateTimerState: vi.fn(async () => {
        clearEngine("g-clr", "A");
        throw new Error("db write failed");
      }),
      broadcast: vi.fn(),
    };
    arm("g-clr", "A", engine, deps);

    await vi.advanceTimersByTimeAsync(4000);

    expect(deps.updateTimerState).toHaveBeenCalledTimes(1);
    expect(deps.broadcast).not.toHaveBeenCalled();
    expect(getAllEngines().has("g-clr:A")).toBe(false);
  });
  it("schedules sections of the same game independently", async () => {
    const deps = {
      updateTimerState: vi.fn().mockResolvedValue(undefined),
      broadcast: vi.fn(),
    };

    // Section A: short play so it fires soon; Section B: long play.
    const engineA = makeEngine({
      playDuration: 2,
      isRunning: true,
      phaseStartedAt: Date.now(),
    });
    const engineB = makeEngine({
      playDuration: 60,
      isRunning: true,
      phaseStartedAt: Date.now(),
    });

    arm("g3", "A", engineA, deps);
    arm("g3", "B", engineB, deps);

    // Cancelling B must not affect A's pending fire.
    cancelGameSchedule("g3", "B");

    await vi.advanceTimersByTimeAsync(4000);

    // Only A fired.
    expect(deps.updateTimerState).toHaveBeenCalledTimes(1);
    expect(deps.updateTimerState).toHaveBeenCalledWith(
      "g3",
      "A",
      expect.any(Object),
    );
  });
});

describe("scheduleGame — Swiss awaitingDraw", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getAllEngines().clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    cancelGameSchedule("g-swiss", "A");
  });

  function makeAwaitingEngine(): BridgeTimerEngine {
    const state: TimerState = {
      version: 1,
      phase: "awaitingDraw",
      board: 1,
      round: 1,
      boardsPerRound: 3,
      totalRounds: 4,
      playDuration: 10,
      moveDuration: 5,
      requiresDrawBetweenRounds: true,
      // isRunning stays false in awaitingDraw, but even if a stale true slipped
      // through, the phase guard must prevent scheduling.
      isRunning: true,
      phaseStartedAt: Date.now(),
      remainingMs: null,
    };
    return new BridgeTimerEngine(state);
  }

  it("does not schedule a timeout while awaiting a draw", async () => {
    const engine = makeAwaitingEngine();
    const deps = {
      updateTimerState: vi.fn().mockResolvedValue(undefined),
      broadcast: vi.fn(),
    };

    arm("g-swiss", "A", engine, deps);

    // No timeout should fire regardless of how far time advances.
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);

    expect(deps.updateTimerState).not.toHaveBeenCalled();
    expect(deps.broadcast).not.toHaveBeenCalled();
  });
});

describe("scheduleGame — a timer cleared or replaced after it was armed", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getAllEngines().clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const deps = () => ({
    updateTimerState: vi.fn().mockResolvedValue(undefined),
    broadcast: vi.fn(),
  });

  it("does nothing when the phase ends: the cleared timer stays cleared", async () => {
    const engine = makeEngine({
      playDuration: 1,
      phaseStartedAt: Date.now(),
    });
    const d = deps();
    arm("g-clear", "A", engine, d);
    clearEngine("g-clear", "A");
    await vi.advanceTimersByTimeAsync(5000);
    expect(d.updateTimerState).not.toHaveBeenCalled();
    expect(d.broadcast).not.toHaveBeenCalled();
    expect(engine.getState().phase).toBe("play");
  });

  it("leaves a replacement engine alone", async () => {
    const old = makeEngine({ playDuration: 1, phaseStartedAt: Date.now() });
    const d = deps();
    arm("g-replace", "A", old, d);
    const replacement = makeEngine({ isRunning: false, phase: null });
    getAllEngines().set("g-replace:A", replacement);
    await vi.advanceTimersByTimeAsync(5000);
    expect(d.updateTimerState).not.toHaveBeenCalled();
    expect(replacement.getState().phase).toBeNull();
  });

  it("neither announces nor re-arms when cleared while the new phase is being saved", async () => {
    const engine = makeEngine({
      playDuration: 1,
      phaseStartedAt: Date.now(),
    });
    const d = deps();
    d.updateTimerState.mockImplementationOnce(async () => {
      clearEngine("g-mid", "A");
    });
    arm("g-mid", "A", engine, d);
    await vi.advanceTimersByTimeAsync(3000);
    expect(d.updateTimerState).toHaveBeenCalledTimes(1);
    expect(d.broadcast).not.toHaveBeenCalled();
    // Not re-armed: the next phase (move) never fires.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(d.updateTimerState).toHaveBeenCalledTimes(1);
  });
});
