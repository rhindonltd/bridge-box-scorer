import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { BridgeTimerEngine, type TimerState } from "@/modules/timer";

vi.mock("server-only", () => ({}));
vi.mock("@/db/game-index/queries/find-all-games", () => ({
  findAllGames: vi.fn(),
}));
vi.mock("@/db/games/queries/find-timer-state", () => ({
  findAllTimerStates: vi.fn(),
}));
vi.mock("@/db/games/actions/update-timer-state", () => ({
  updateTimerState: vi.fn(),
}));
vi.mock("@/services/timer/engine-store", () => ({ getEngine: vi.fn() }));
vi.mock("@/services/timer/scheduler", () => ({ scheduleGame: vi.fn() }));
const mockLog = vi.hoisted(() => ({
  error: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
}));
vi.mock("@/lib/log", () => ({ logger: mockLog }));

import { findAllGames } from "@/db/game-index/queries/find-all-games";
import { findAllTimerStates } from "@/db/games/queries/find-timer-state";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { getEngine } from "@/services/timer/engine-store";
import { scheduleGame } from "@/services/timer/scheduler";
import { resumeTimersAtStartup } from "./resume-timers";

function makeState(overrides: Partial<TimerState> = {}): TimerState {
  return {
    version: 1,
    phase: "play",
    board: 1,
    round: 1,
    boardsPerRound: 3,
    totalRounds: 5,
    playDuration: 420,
    moveDuration: 60,
    isRunning: true,
    phaseStartedAt: Date.now(),
    remainingMs: null,
    ...overrides,
  };
}

/** Saved timers per game, keyed by section; engines are built from them. */
function withTimers(byGame: Record<string, Record<string, TimerState>>) {
  vi.mocked(findAllGames).mockResolvedValue(
    Object.keys(byGame).map((gameId) => ({ gameId })) as never,
  );
  vi.mocked(findAllTimerStates).mockImplementation(
    async (gameId: string) => new Map(Object.entries(byGame[gameId])) as never,
  );
  const engines = new Map<string, BridgeTimerEngine>();
  vi.mocked(getEngine).mockImplementation(async (gameId, section) => {
    const key = `${gameId}:${section}`;
    if (!engines.has(key)) {
      engines.set(key, new BridgeTimerEngine({ ...byGame[gameId][section] }));
    }
    return engines.get(key)!;
  });
  return engines;
}

describe("resumeTimersAtStartup", () => {
  const broadcast = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2024-01-01T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("re-arms a timer that still has time left, changing nothing else", async () => {
    // Two minutes into a seven-minute round.
    const engines = withTimers({
      g1: { A: makeState({ phaseStartedAt: Date.now() - 120_000 }) },
    });
    await resumeTimersAtStartup(broadcast);
    const engine = engines.get("g1:A")!;
    expect(scheduleGame).toHaveBeenCalledWith("g1", "A", engine, {
      updateTimerState,
      broadcast,
    });
    expect(engine.getState().isRunning).toBe(true);
    expect(updateTimerState).not.toHaveBeenCalled();
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("pauses a timer whose phase ran out while the server was down", async () => {
    // The box was off for ten minutes during a seven-minute round.
    const engines = withTimers({
      g1: { A: makeState({ phaseStartedAt: Date.now() - 600_000 }) },
    });
    await resumeTimersAtStartup(broadcast);
    const paused = engines.get("g1:A")!.getState();
    expect(paused).toMatchObject({
      phase: "play",
      round: 1,
      isRunning: false,
      remainingMs: 0,
      pausedByRestart: true,
    });
    expect(updateTimerState).toHaveBeenCalledWith("g1", "A", paused);
    expect(broadcast).toHaveBeenCalledWith("g1", "A", paused);
    expect(scheduleGame).not.toHaveBeenCalled();
  });

  it("leaves alone timers that were not counting down", async () => {
    withTimers({
      g1: {
        A: makeState({ isRunning: false, remainingMs: 60_000 }),
        B: makeState({ phase: "finished" }),
        C: makeState({ phase: "awaitingDraw" }),
        D: makeState({ phase: null, isRunning: false }),
      },
    });
    await resumeTimersAtStartup(broadcast);
    expect(getEngine).not.toHaveBeenCalled();
    expect(scheduleGame).not.toHaveBeenCalled();
    expect(updateTimerState).not.toHaveBeenCalled();
  });

  it("handles every section of every game", async () => {
    withTimers({
      g1: { A: makeState(), B: makeState() },
      g2: { A: makeState() },
    });
    await resumeTimersAtStartup(broadcast);
    expect(scheduleGame).toHaveBeenCalledTimes(3);
  });

  it("gives up quietly when the games can't be listed", async () => {
    vi.mocked(findAllGames).mockRejectedValue(new Error("db gone"));
    await expect(resumeTimersAtStartup(broadcast)).resolves.toBeUndefined();
    expect(mockLog.error).toHaveBeenCalled();
  });

  it("moves on to the next game when one game's timers can't be read", async () => {
    withTimers({ g1: {}, g2: { A: makeState() } });
    vi.mocked(findAllTimerStates).mockRejectedValueOnce(new Error("locked"));
    await resumeTimersAtStartup(broadcast);
    expect(mockLog.error).toHaveBeenCalled();
    expect(scheduleGame).toHaveBeenCalledWith(
      "g2",
      "A",
      expect.anything(),
      expect.anything(),
    );
  });

  it("moves on to the next section when one fails", async () => {
    withTimers({
      g1: {
        A: makeState({ phaseStartedAt: Date.now() - 600_000 }),
        B: makeState(),
      },
    });
    vi.mocked(updateTimerState).mockRejectedValueOnce(new Error("disk full"));
    await resumeTimersAtStartup(broadcast);
    expect(mockLog.error).toHaveBeenCalled();
    expect(scheduleGame).toHaveBeenCalledWith(
      "g1",
      "B",
      expect.anything(),
      expect.anything(),
    );
  });
});
