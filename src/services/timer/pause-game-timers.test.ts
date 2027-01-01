import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/db/games/queries/find-timer-state", () => ({
  findAllTimerStates: vi.fn(),
  findTimerState: vi.fn(async () => null),
}));
vi.mock("@/db/games/actions/update-timer-state", () => ({
  updateTimerState: vi.fn(async () => undefined),
}));
vi.mock("@/services/timer/scheduler", () => ({
  cancelGameSchedule: vi.fn(),
}));
const mockLog = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/log", () => ({ logger: mockLog }));

import { findAllTimerStates } from "@/db/games/queries/find-timer-state";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import { clearEngine, getAllEngines } from "@/services/timer/engine-store";
import {
  BridgeTimerEngine,
  buildConfiguredTimerState,
  type TimerState,
} from "@/modules/timer";
import { pauseGameTimers } from "./pause-game-timers";

function engineIn(section: string, over: Partial<TimerState>) {
  const state: TimerState = {
    ...buildConfiguredTimerState({
      boardsPerRound: 2,
      totalRounds: 3,
      playDuration: 60,
      moveDuration: 10,
    }),
    phase: "play",
    ...over,
  };
  const engine = new BridgeTimerEngine(state);
  getAllEngines().set(`g1:${section}`, engine);
  return engine;
}

function timersFor(...sections: string[]) {
  vi.mocked(findAllTimerStates).mockResolvedValue(
    new Map(sections.map((s) => [s, {} as TimerState])),
  );
}

describe("pauseGameTimers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAllEngines().clear();
  });

  it("pauses each running section timer, saves it and tells its timer room", async () => {
    const a = engineIn("A", { isRunning: true, phaseStartedAt: Date.now() });
    const b = engineIn("B", { isRunning: true, phaseStartedAt: Date.now() });
    timersFor("A", "B");
    const broadcast = vi.fn();
    await pauseGameTimers("g1", broadcast);
    for (const [section, engine] of [
      ["A", a],
      ["B", b],
    ] as const) {
      expect(engine.getState()).toMatchObject({
        isRunning: false,
        phaseStartedAt: null,
      });
      expect(cancelGameSchedule).toHaveBeenCalledWith("g1", section);
      expect(updateTimerState).toHaveBeenCalledWith(
        "g1",
        section,
        engine.getState(),
      );
      expect(broadcast).toHaveBeenCalledWith("g1", section, engine.getState());
    }
  });

  it("leaves a timer that is not running as it is, and says nothing", async () => {
    engineIn("A", { isRunning: false, remainingMs: 5_000 });
    engineIn("B", { phase: "awaitingDraw", isRunning: false });
    timersFor("A", "B", "C"); // C: saved but gone by the time it is read
    const broadcast = vi.fn();
    await pauseGameTimers("g1", broadcast);
    expect(updateTimerState).not.toHaveBeenCalled();
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("still pauses and saves without a socket server", async () => {
    const a = engineIn("A", { isRunning: true, phaseStartedAt: Date.now() });
    timersFor("A");
    await pauseGameTimers("g1", null);
    expect(a.getState().isRunning).toBe(false);
    expect(updateTimerState).toHaveBeenCalledTimes(1);
  });

  it("does not announce a timer cleared while its pause was saved", async () => {
    engineIn("A", { isRunning: true, phaseStartedAt: Date.now() });
    timersFor("A");
    vi.mocked(updateTimerState).mockImplementationOnce(async () => {
      clearEngine("g1", "A");
    });
    const broadcast = vi.fn();
    await pauseGameTimers("g1", broadcast);
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("still pauses the other sections when one fails, and logs it", async () => {
    engineIn("A", { isRunning: true, phaseStartedAt: Date.now() });
    const b = engineIn("B", { isRunning: true, phaseStartedAt: Date.now() });
    timersFor("A", "B");
    vi.mocked(updateTimerState).mockRejectedValueOnce(new Error("disk full"));
    await pauseGameTimers("g1", vi.fn());
    expect(b.getState().isRunning).toBe(false);
    expect(updateTimerState).toHaveBeenCalledTimes(2);
    expect(mockLog.error).toHaveBeenCalledWith(
      expect.objectContaining({ section: "A" }),
      "Failed to pause timer",
    );
  });

  it("logs and does nothing when the game's timers cannot be read", async () => {
    vi.mocked(findAllTimerStates).mockRejectedValueOnce(new Error("gone"));
    await expect(pauseGameTimers("g1", vi.fn())).resolves.toBeUndefined();
    expect(mockLog.error).toHaveBeenCalledWith(
      expect.objectContaining({ gameId: "g1" }),
      "Failed to read timers to pause",
    );
  });
});
