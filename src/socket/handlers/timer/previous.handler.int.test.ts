/**
 * Stepping a section timer back a phase on the real stack: the production
 * socket server, the real director check, engine store and scheduler, and the
 * game's real database. The scheduler and the save are wrapped, not replaced,
 * so a test can see the phase change re-armed and make one save fail.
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
import { emitWithAck } from "@/socket/test/socket-helpers";

describe("registerPreviousHandler (integration)", () => {
  let t: TimerStack;
  afterEach(async () => {
    await t.stop();
  });

  it("steps to the previous phase, persists, broadcasts and reschedules", async () => {
    t = await startTimerStack();
    // On to round 2's move, running, so stepping back lands in round 1's play.
    await t.command(SocketEvents.NEXT_ROUND_TIMER);
    vi.mocked(scheduleGame).mockClear();
    const sync = t.nextSync(t.director);

    expect(await t.command(SocketEvents.PREVIOUS_TIMER)).toEqual({
      success: true,
    });

    expect(await t.saved()).toMatchObject({ phase: "play", round: 1 });
    expect(await sync).toMatchObject({ phase: "play", round: 1 });
    expect(scheduleGame).toHaveBeenCalledWith(
      t.gameId,
      "A",
      expect.anything(),
      expect.anything(),
    );
  });

  it("rejects an invalid payload (no engine lookup)", async () => {
    t = await startTimerStack();
    const before = await t.saved();
    vi.mocked(updateTimerState).mockClear();

    // Missing gameId / directorToken fails the schema, so the handler is acked
    // an "Invalid request" failure and never touches the timer.
    const res = await emitWithAck(t.director, SocketEvents.PREVIOUS_TIMER, {
      restart: 123,
    });

    expect(res).toEqual({ success: false, error: "Invalid request" });
    expect(updateTimerState).not.toHaveBeenCalled();
    expect(await t.saved()).toEqual(before);
  });

  it("acks a generic failure when persistence fails, and keeps the saved timer", async () => {
    t = await startTimerStack();
    await t.command(SocketEvents.NEXT_ROUND_TIMER);
    const before = await t.saved();
    vi.mocked(scheduleGame).mockClear();
    vi.mocked(updateTimerState).mockRejectedValueOnce(new Error("db down"));

    const res = await t.command(SocketEvents.PREVIOUS_TIMER);

    expect(res).toEqual({ success: false, error: "Internal error" });
    // Still round 2's move, as saved; its phase change is re-armed for that
    // saved state, never for the unsaved step back.
    expect(await t.saved()).toEqual(before);
    expect((await t.requestState(t.director)).data).toMatchObject(before!);
    expect(scheduleGame).toHaveBeenCalledTimes(1);
    expect(vi.mocked(scheduleGame).mock.calls[0][2].getState()).toEqual(before);
  });
});
