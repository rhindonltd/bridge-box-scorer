import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { makeTimerBroadcaster } from "@/socket/handlers/timer/broadcast-timer";
import { createDbHarness, type DbHarness } from "@/db/test/db-int-harness";
import { buildConfiguredTimerState } from "@/modules/timer/timer-state";

// The real scheduler, watched: the test sees which running timers it arms.
// Each test cancels what it armed, so no timeout is left pending.
vi.mock("@/services/timer/scheduler", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/services/timer/scheduler")>();
  return { ...real, scheduleGame: vi.fn(real.scheduleGame) };
});

/**
 * End-to-end (real per-game DB) coverage of the save-config -> game-start
 * promotion path, now per section: each section's configured timer is promoted
 * into an independent running timer when the game starts.
 */
describe("promoteTimerAtGameStart (real games db, per section)", () => {
  let harness: DbHarness;

  beforeEach(async () => {
    harness = createDbHarness("games");
    await harness.setup();
  });

  afterEach(async () => {
    const { cancelGameSchedule } = await import("@/services/timer/scheduler");
    cancelGameSchedule(harness.gameId, "A");
    cancelGameSchedule(harness.gameId, "B");
    harness.teardown();
    vi.clearAllMocks();
  });

  function makeIo() {
    const emit = vi.fn();
    return { io: { to: vi.fn(() => ({ emit })) } as never, emit };
  }

  const config = {
    boardsPerRound: 3,
    totalRounds: 6,
    playDuration: 420,
    moveDuration: 90,
  };

  it("promotes each configured section into an independent running timer", async () => {
    const { updateTimerState } =
      await import("@/db/games/actions/update-timer-state");
    const { findTimerState } =
      await import("@/db/games/queries/find-timer-state");
    const { promoteTimerAtGameStart } =
      await import("@/services/timer/promote-timer");
    const { scheduleGame } = await import("@/services/timer/scheduler");

    // Two sections configured with different totals.
    await updateTimerState(
      harness.gameId,
      "A",
      buildConfiguredTimerState({ ...config, totalRounds: 6 }),
    );
    await updateTimerState(
      harness.gameId,
      "B",
      buildConfiguredTimerState({ ...config, totalRounds: 9 }),
    );

    const { io } = makeIo();
    await promoteTimerAtGameStart(harness.gameId, makeTimerBroadcaster(io));

    const a = await findTimerState(harness.gameId, "A");
    const b = await findTimerState(harness.gameId, "B");

    expect(a?.phase).toBe("play");
    expect(a?.isRunning).toBe(true);
    expect(a?.totalRounds).toBe(6);

    expect(b?.phase).toBe("play");
    expect(b?.isRunning).toBe(true);
    expect(b?.totalRounds).toBe(9);

    // One scheduled timer per section.
    expect(scheduleGame).toHaveBeenCalledTimes(2);
  });

  it("promotes only the section that was configured", async () => {
    const { updateTimerState } =
      await import("@/db/games/actions/update-timer-state");
    const { findTimerState } =
      await import("@/db/games/queries/find-timer-state");
    const { promoteTimerAtGameStart } =
      await import("@/services/timer/promote-timer");

    await updateTimerState(
      harness.gameId,
      "A",
      buildConfiguredTimerState(config),
    );

    const { io } = makeIo();
    await promoteTimerAtGameStart(harness.gameId, makeTimerBroadcaster(io));

    expect((await findTimerState(harness.gameId, "A"))?.isRunning).toBe(true);
    // Section B never had a config.
    expect(await findTimerState(harness.gameId, "B")).toBeNull();
  });

  it("does nothing when no section was configured", async () => {
    const { promoteTimerAtGameStart } =
      await import("@/services/timer/promote-timer");
    const { scheduleGame } = await import("@/services/timer/scheduler");

    const { io, emit } = makeIo();
    await promoteTimerAtGameStart(harness.gameId, makeTimerBroadcaster(io));

    expect(emit).not.toHaveBeenCalled();
    expect(scheduleGame).not.toHaveBeenCalled();
  });

  it("does not re-promote a section that is already running", async () => {
    const { updateTimerState } =
      await import("@/db/games/actions/update-timer-state");
    const { findTimerState } =
      await import("@/db/games/queries/find-timer-state");
    const { promoteTimerAtGameStart } =
      await import("@/services/timer/promote-timer");

    const startedAt = Date.now() - 5000;
    // A is already live; B is a fresh config.
    await updateTimerState(harness.gameId, "A", {
      ...buildConfiguredTimerState(config),
      phase: "play",
      isRunning: true,
      phaseStartedAt: startedAt,
      remainingMs: null,
    });
    await updateTimerState(
      harness.gameId,
      "B",
      buildConfiguredTimerState(config),
    );

    const { io } = makeIo();
    await promoteTimerAtGameStart(harness.gameId, makeTimerBroadcaster(io));

    // A unchanged; B now running.
    expect((await findTimerState(harness.gameId, "A"))?.phaseStartedAt).toBe(
      startedAt,
    );
    expect((await findTimerState(harness.gameId, "B"))?.isRunning).toBe(true);
  });
});
