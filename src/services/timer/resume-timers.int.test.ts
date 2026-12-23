// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createDbHarness, type DbHarness } from "@/db/test/db-int-harness";
import type { TimerState } from "@/modules/timer";

// The game index is not under test: list the harness's game as started.
vi.mock("@/db/game-index/queries/find-all-games", () => ({
  findAllGames: vi.fn(),
}));
// The scheduler uses real timers; stub it so no timeout is left pending.
vi.mock("@/services/timer/scheduler", () => ({ scheduleGame: vi.fn() }));

/**
 * The restart path against a real per-game database: timers saved as running
 * are read back, and each is either re-armed or paused and saved.
 */
describe("resumeTimersAtStartup (real games db)", () => {
  let harness: DbHarness;
  beforeEach(async () => {
    harness = createDbHarness("games");
    await harness.setup();
    const { findAllGames } =
      await import("@/db/game-index/queries/find-all-games");
    vi.mocked(findAllGames).mockResolvedValue([
      { gameId: harness.gameId },
    ] as never);
  });
  afterEach(async () => {
    // The engine store lives on globalThis: drop this game's engines.
    const { clearEngine } = await import("@/services/timer/game-store");
    clearEngine(harness.gameId, "A");
    clearEngine(harness.gameId, "B");
    harness.teardown();
    vi.clearAllMocks();
  });

  function running(startedMsAgo: number): TimerState {
    return {
      version: 1,
      phase: "play",
      board: 1,
      round: 2,
      boardsPerRound: 3,
      totalRounds: 6,
      playDuration: 420,
      moveDuration: 90,
      isRunning: true,
      phaseStartedAt: Date.now() - startedMsAgo,
      remainingMs: null,
    };
  }

  it("re-arms a section with time left and pauses one that ran out", async () => {
    const { updateTimerState } =
      await import("@/db/games/actions/update-timer-state");
    const { findTimerState } =
      await import("@/db/games/queries/find-timer-state");
    const { scheduleGame } = await import("@/services/timer/scheduler");
    const { resumeTimersAtStartup } =
      await import("@/services/timer/resume-timers");
    // Section A is 2 minutes into a 7-minute round; section B's round ended
    // 3 minutes ago, while the server was down.
    await updateTimerState(harness.gameId, "A", running(120_000));
    await updateTimerState(harness.gameId, "B", running(600_000));
    const broadcast = vi.fn();

    await resumeTimersAtStartup(broadcast);

    expect(scheduleGame).toHaveBeenCalledTimes(1);
    expect(scheduleGame).toHaveBeenCalledWith(
      harness.gameId,
      "A",
      expect.anything(),
      expect.anything(),
    );
    expect(await findTimerState(harness.gameId, "A")).toMatchObject({
      isRunning: true,
      round: 2,
    });
    const b = await findTimerState(harness.gameId, "B");
    expect(b).toMatchObject({
      phase: "play",
      round: 2,
      isRunning: false,
      remainingMs: 0,
      pausedByRestart: true,
    });
    expect(broadcast).toHaveBeenCalledWith(harness.gameId, "B", b);
  });
});
