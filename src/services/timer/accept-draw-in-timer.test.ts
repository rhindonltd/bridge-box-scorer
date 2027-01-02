import { describe, it, expect, vi, beforeEach } from "vitest";

// No saved timers: the store serves only engines a test puts in it.
vi.mock("@/db/game/queries/find-timer-state", () => ({
  findTimerState: vi.fn(async () => null),
}));
vi.mock("@/db/game/actions/update-timer-state", () => ({
  updateTimerState: vi.fn(async () => undefined),
}));
vi.mock("@/services/timer/scheduler", () => ({
  scheduleGame: vi.fn(),
  cancelGameSchedule: vi.fn(),
}));
const mockLog = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/log", () => ({ logger: mockLog }));

import { updateTimerState } from "@/db/game/actions/update-timer-state";
import { scheduleGame, cancelGameSchedule } from "@/services/timer/scheduler";
import { clearEngine, getAllEngines } from "@/services/timer/engine-store";
import {
  BridgeTimerEngine,
  buildConfiguredTimerState,
  type TimerState,
} from "@/modules/timer";
import { makeTimerBroadcaster } from "@/socket/broadcast/timer-sync";
import { acceptDrawInTimer } from "./accept-draw-in-timer";

function swissEngine(over: Partial<TimerState>) {
  const engine = new BridgeTimerEngine({
    ...buildConfiguredTimerState({
      boardsPerRound: 2,
      totalRounds: 4,
      playDuration: 60,
      moveDuration: 30,
      requiresDrawBetweenRounds: true,
    }),
    drawnRound: 1,
    ...over,
  });
  getAllEngines().set("g1:A", engine);
  return engine;
}

function fakeIo() {
  const emit = vi.fn();
  return { to: vi.fn(() => ({ emit })), _emit: emit };
}

describe("acceptDrawInTimer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAllEngines().clear();
  });

  it("starts the move for a timer waiting for the round, saves, pushes and re-arms", async () => {
    const engine = swissEngine({ phase: "awaitingDraw", round: 1 });
    const io = fakeIo();
    await acceptDrawInTimer("g1", "A", 2, makeTimerBroadcaster(io as never));
    expect(engine.getState()).toMatchObject({ phase: "move", round: 2 });
    expect(cancelGameSchedule).toHaveBeenCalledWith("g1", "A");
    expect(updateTimerState).toHaveBeenCalledWith("g1", "A", engine.getState());
    expect(io._emit).toHaveBeenCalledWith(
      "timer:sync",
      expect.objectContaining({ phase: "move", drawnRound: 2 }),
    );
    expect(scheduleGame).toHaveBeenCalledTimes(1);
  });

  it("records the draw during a break: saved and pushed, the break's schedule left as it is", async () => {
    const engine = swissEngine({
      phase: "break",
      round: 2,
      isRunning: true,
      phaseStartedAt: Date.now(),
      breakDurationMs: 600_000,
    });
    const io = fakeIo();
    await acceptDrawInTimer("g1", "A", 2, makeTimerBroadcaster(io as never));
    expect(engine.getState()).toMatchObject({ phase: "break", drawnRound: 2 });
    expect(updateTimerState).toHaveBeenCalledTimes(1);
    expect(io._emit).toHaveBeenCalledTimes(1);
    expect(cancelGameSchedule).not.toHaveBeenCalled();
    expect(scheduleGame).not.toHaveBeenCalled();
  });

  it("does nothing for a repeated acceptance", async () => {
    swissEngine({ phase: "move", round: 2, drawnRound: 2 });
    const io = fakeIo();
    await acceptDrawInTimer("g1", "A", 2, makeTimerBroadcaster(io as never));
    expect(updateTimerState).not.toHaveBeenCalled();
    expect(io._emit).not.toHaveBeenCalled();
  });

  it("does nothing when the section has no timer", async () => {
    const io = fakeIo();
    await acceptDrawInTimer("g1", "A", 2, makeTimerBroadcaster(io as never));
    expect(updateTimerState).not.toHaveBeenCalled();
  });

  it("announces and arms nothing when the timer is cleared while it is saved", async () => {
    swissEngine({ phase: "awaitingDraw", round: 1 });
    vi.mocked(updateTimerState).mockImplementationOnce(async () => {
      clearEngine("g1", "A");
    });
    const io = fakeIo();
    await acceptDrawInTimer("g1", "A", 2, makeTimerBroadcaster(io as never));
    expect(io._emit).not.toHaveBeenCalled();
    expect(scheduleGame).not.toHaveBeenCalled();
  });

  it("logs a failure rather than failing the draw", async () => {
    swissEngine({ phase: "awaitingDraw", round: 1 });
    vi.mocked(updateTimerState).mockRejectedValueOnce(new Error("disk full"));
    await expect(
      acceptDrawInTimer("g1", "A", 2, makeTimerBroadcaster(fakeIo() as never)),
    ).resolves.toBeUndefined();
    expect(mockLog.error).toHaveBeenCalledWith(
      expect.objectContaining({ gameId: "g1", section: "A", round: 2 }),
      "Failed to record an accepted draw in the timer",
    );
  });
});
