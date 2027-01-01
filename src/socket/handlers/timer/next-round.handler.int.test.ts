/**
 * Stepping a section timer on to its next phase on the real stack: the
 * production socket server, the real director check and engine store, and the
 * game's real database.
 */
import { afterEach, describe, expect, it } from "vitest";
import { SocketEvents } from "@/socket/socket-events";
import { startTimerStack, type TimerStack } from "@/socket/test/timer-stack";

describe("registerNextRoundHandler (integration)", () => {
  let t: TimerStack;
  afterEach(async () => {
    await t.stop();
  });

  it("advances to next phase and broadcasts timer:sync", async () => {
    t = await startTimerStack();
    await t.command(SocketEvents.PAUSE_TIMER);
    const sync = t.nextSync(t.director);

    expect(await t.command(SocketEvents.NEXT_ROUND_TIMER)).toEqual({
      success: true,
    });

    // From play round 1, the next phase is the move into round 2.
    expect(await sync).toMatchObject({
      phase: "move",
      round: 2,
      isRunning: false,
      section: "A",
    });
    expect(await sync).toHaveProperty("serverNow");
    expect(await t.saved()).toMatchObject({
      phase: "move",
      round: 2,
      isRunning: false,
    });
  });

  it("non-director is silently rejected (no broadcast)", async () => {
    t = await startTimerStack();
    const before = await t.saved();
    const sync = t.nextSync(t.director, 500);

    const ack = await t.command(SocketEvents.NEXT_ROUND_TIMER, {
      directorToken: "bad-token",
    });

    expect(ack).toEqual({ success: false, error: "Unauthorized" });
    expect(await sync).toBe("none");
    expect(await t.saved()).toEqual(before);
  });

  it("no-op when engine not found (no broadcast)", async () => {
    t = await startTimerStack({ timer: false });
    const sync = t.nextSync(t.director, 500);

    await t.command(SocketEvents.NEXT_ROUND_TIMER);

    expect(await sync).toBe("none");
    expect(await t.saved()).toBeNull();
  });
});
