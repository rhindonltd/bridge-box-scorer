/**
 * Adding or taking off time on a section timer, on the real stack: the
 * production socket server, the real director check, engine store and
 * scheduler, and the game's real database. The scheduler and the save are
 * wrapped, not replaced, so a test can see the phase change re-armed and make
 * one save fail.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/services/timer/scheduler", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/services/timer/scheduler")>();
  return { ...real, scheduleGame: vi.fn(real.scheduleGame) };
});
vi.mock("@/db/games/actions/update-timer-state", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/games/actions/update-timer-state")
    >();
  return { ...real, updateTimerState: vi.fn(real.updateTimerState) };
});
import { scheduleGame } from "@/services/timer/scheduler";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { SocketEvents } from "@/socket/socket-events";
import { startTimerStack, type TimerStack } from "@/socket/test/timer-stack";

describe("registerAdjustTimeHandler (integration)", () => {
  let t: TimerStack;
  afterEach(async () => {
    await t.stop();
  });

  /** A live timer paused in round 1's play, so its time left is fixed. */
  async function pausedTimer() {
    t = await startTimerStack();
    await t.command(SocketEvents.PAUSE_TIMER);
    vi.mocked(scheduleGame).mockClear();
  }

  it("adjusts time, persists, broadcasts timer:sync and reschedules", async () => {
    await pausedTimer();
    const before = (await t.saved())!.remainingMs!;
    const sync = t.nextSync(t.director);

    expect(
      await t.command(SocketEvents.ADJUST_TIME_TIMER, { deltaSeconds: 30 }),
    ).toEqual({ success: true });

    const saved = await t.saved();
    expect(saved!.remainingMs).toBe(before + 30_000);
    expect(await sync).toMatchObject({
      phase: "play",
      remainingMs: before + 30_000,
    });
    expect(scheduleGame).toHaveBeenCalledWith(
      t.gameId,
      "A",
      expect.anything(),
      expect.anything(),
    );
  });

  it("does nothing when the engine is missing", async () => {
    t = await startTimerStack({ timer: false });
    vi.mocked(scheduleGame).mockClear();
    const sync = t.nextSync(t.director, 500);

    await t.command(SocketEvents.ADJUST_TIME_TIMER, { deltaSeconds: 30 });

    expect(await sync).toBe("none");
    expect(await t.saved()).toBeNull();
    expect(scheduleGame).not.toHaveBeenCalled();
  });

  it("acks a generic failure when persistence fails, and keeps the saved timer", async () => {
    await pausedTimer();
    const before = await t.saved();
    vi.mocked(updateTimerState).mockRejectedValueOnce(new Error("db down"));

    const res = await t.command(SocketEvents.ADJUST_TIME_TIMER, {
      deltaSeconds: 30,
    });

    expect(res).toEqual({ success: false, error: "Internal error" });
    // The unsaved 30 s is not served: the timer is what is saved, and the
    // only phase change armed is for that saved (paused) state.
    expect(await t.saved()).toEqual(before);
    expect((await t.requestState(t.director)).data).toMatchObject(before!);
    for (const [, , engine] of vi.mocked(scheduleGame).mock.calls) {
      expect(engine.getState()).toEqual(before);
    }
  });
});
