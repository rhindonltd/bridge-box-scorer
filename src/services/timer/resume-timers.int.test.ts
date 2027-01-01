import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createDbHarness, type DbHarness } from "@/db/test/db-int-harness";
import { indexGame } from "@/db/test/index-game";
import { seedFixtureMatch, withFixtureMatchId } from "@/mocks/fixtures/db-rows";
import type { TimerState } from "@/modules/timer";
// The real scheduler, watched: the test sees which section it re-arms.
vi.mock("@/services/timer/scheduler", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/services/timer/scheduler")>();
  return { ...real, scheduleGame: vi.fn(real.scheduleGame) };
});
/**
 * The restart path against real databases: the games listed in the game
 * index are read, timers saved as running are read back, and each is either
 * re-armed or paused and saved.
 */
describe("resumeTimersAtStartup (real games db)", () => {
  let harness: DbHarness;
  beforeEach(async () => {
    harness = createDbHarness("games");
    await harness.setup();
    // Listed in the game index, and started: its boards are written.
    await indexGame(harness.gameId);
    const { requireGameDb } = await import("@/db/games");
    const { createBoard } = await import("@/db/test/create-board");
    seedFixtureMatch(requireGameDb(harness.gameId));
    await createBoard(
      harness.gameId,
      withFixtureMatchId({
        section: "A",
        roundNumber: 1,
        tableNumber: 1,
        boardNumber: 1,
        ns: "A1NS",
        ew: "A1EW",
      }),
    );
  });
  afterEach(async () => {
    // Drop the phase change the restart re-armed for section A.
    const { cancelGameSchedule } = await import("@/services/timer/scheduler");
    cancelGameSchedule(harness.gameId, "A");
    // The engine store lives on globalThis: drop this game's engines.
    const { clearEngine } = await import("@/services/timer/engine-store");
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
