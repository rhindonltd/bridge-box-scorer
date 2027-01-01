import { describe, it, expect, vi, beforeEach } from "vitest";

// The game is open: the finalised guard (tested on its own) lets events through.
vi.mock("@/db/game-index/queries/is-game-finalised", () => ({
  isGameFinalised: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/services/security/validate-director-token", () => ({
  validateDirectorToken: vi.fn(() => true),
}));
// No saved timers: the store serves only engines a test puts in it.
vi.mock("@/db/games/queries/find-timer-state", () => ({
  findTimerState: vi.fn(async () => null),
}));
vi.mock("@/db/games/actions/update-timer-state", () => ({
  updateTimerState: vi.fn(async () => undefined),
}));
vi.mock("@/services/timer/scheduler", () => ({
  cancelGameSchedule: vi.fn(),
  scheduleGame: vi.fn(),
}));

import { BridgeTimerEngine, buildConfiguredTimerState } from "@/modules/timer";
import { clearEngine, getAllEngines } from "@/services/timer/engine-store";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { scheduleGame } from "@/services/timer/scheduler";
import { HandlerError } from "@/socket/handlers/handler-wrapper";
import { makeDirectorTimerRunner } from "./with-director-timer";

const payload = { gameId: "g1", section: "A", directorToken: "tok" };

function liveEngine() {
  const engine = new BridgeTimerEngine({
    ...buildConfiguredTimerState({
      boardsPerRound: 2,
      totalRounds: 3,
      playDuration: 60,
      moveDuration: 10,
    }),
    phase: "play",
  });
  getAllEngines().set("g1:A", engine);
  return engine;
}

function fakeIo() {
  const emit = vi.fn();
  return { to: vi.fn(() => ({ emit })), _emit: emit } as never as {
    to: ReturnType<typeof vi.fn>;
    _emit: ReturnType<typeof vi.fn>;
  };
}

describe("makeDirectorTimerRunner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAllEngines().clear();
  });

  it("applies the command, saves, announces and re-arms the live engine", async () => {
    const engine = liveEngine();
    const io = fakeIo();
    await makeDirectorTimerRunner(io as never)(payload, (e) => e.start());
    expect(engine.getState().isRunning).toBe(true);
    expect(updateTimerState).toHaveBeenCalledTimes(1);
    expect(io._emit).toHaveBeenCalledWith(
      "timer:sync",
      expect.objectContaining({ isRunning: true, section: "A" }),
    );
    expect(scheduleGame).toHaveBeenCalledTimes(1);
  });

  it("refuses with 'Timer not found' once the section has no timer", async () => {
    const io = fakeIo();
    await expect(
      makeDirectorTimerRunner(io as never)(payload, (e) => e.start()),
    ).rejects.toEqual(new HandlerError("Timer not found"));
    expect(updateTimerState).not.toHaveBeenCalled();
  });

  it("refuses and saves nothing when the timer is cleared while the change reads", async () => {
    liveEngine();
    const io = fakeIo();
    await expect(
      makeDirectorTimerRunner(io as never)(payload, async (e) => {
        // A movement change lands while the change awaits a read.
        clearEngine("g1", "A");
        e.start();
      }),
    ).rejects.toEqual(new HandlerError("Timer not found"));
    expect(updateTimerState).not.toHaveBeenCalled();
    expect(io._emit).not.toHaveBeenCalled();
  });
  it("announces and re-arms nothing when the timer is cleared while its state is saved", async () => {
    liveEngine();
    vi.mocked(updateTimerState).mockImplementationOnce(async () => {
      // A movement change removes the timer mid-command.
      clearEngine("g1", "A");
    });
    const io = fakeIo();
    await makeDirectorTimerRunner(io as never)(payload, (e) => e.start());
    expect(io._emit).not.toHaveBeenCalled();
    expect(scheduleGame).not.toHaveBeenCalled();
  });
});
