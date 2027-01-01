import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/db/games/queries/find-timer-state", () => ({
  findTimerState: vi.fn(async () => null),
}));
vi.mock("@/db/games/actions/update-timer-state", () => ({
  updateTimerState: vi.fn(async () => undefined),
}));
vi.mock("@/services/timer/scheduler", () => ({
  cancelGameSchedule: vi.fn(),
}));

import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import { clearEngine, getAllEngines } from "@/services/timer/engine-store";
import {
  BridgeTimerEngine,
  buildConfiguredTimerState,
  type TimerState,
} from "@/modules/timer";
import { applyTimerRoundCount } from "./apply-round-count";

function swissEngine(over: Partial<TimerState>) {
  const engine = new BridgeTimerEngine({
    ...buildConfiguredTimerState({
      boardsPerRound: 2,
      totalRounds: 4,
      playDuration: 60,
      moveDuration: 30,
      requiresDrawBetweenRounds: true,
    }),
    ...over,
  });
  getAllEngines().set("g1:A", engine);
  return engine;
}

describe("applyTimerRoundCount", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAllEngines().clear();
  });

  it("finishes a timer waiting for a round the event no longer has, with nothing left pending", async () => {
    const engine = swissEngine({ phase: "awaitingDraw", round: 3 });
    const broadcast = vi.fn();
    await applyTimerRoundCount("g1", "A", 3, broadcast);
    expect(engine.getState()).toMatchObject({
      phase: "finished",
      totalRounds: 3,
    });
    expect(cancelGameSchedule).toHaveBeenCalledWith("g1", "A");
    expect(updateTimerState).toHaveBeenCalledWith("g1", "A", engine.getState());
    expect(broadcast).toHaveBeenCalledWith("g1", "A", engine.getState());
  });

  it("keeps a countdown running and only records the new count", async () => {
    const engine = swissEngine({
      phase: "play",
      round: 2,
      isRunning: true,
      phaseStartedAt: Date.now(),
    });
    await applyTimerRoundCount("g1", "A", 6, null);
    expect(engine.getState()).toMatchObject({
      phase: "play",
      isRunning: true,
      totalRounds: 6,
    });
    expect(cancelGameSchedule).not.toHaveBeenCalled();
    expect(updateTimerState).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the section has no timer", async () => {
    await applyTimerRoundCount("g1", "A", 3, vi.fn());
    expect(updateTimerState).not.toHaveBeenCalled();
  });

  it("announces nothing when the timer is cleared while it is saved", async () => {
    swissEngine({ phase: "awaitingDraw", round: 3 });
    vi.mocked(updateTimerState).mockImplementationOnce(async () => {
      clearEngine("g1", "A");
    });
    const broadcast = vi.fn();
    await applyTimerRoundCount("g1", "A", 3, broadcast);
    expect(broadcast).not.toHaveBeenCalled();
  });
});
