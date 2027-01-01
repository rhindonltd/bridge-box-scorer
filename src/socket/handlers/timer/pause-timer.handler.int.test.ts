/**
 * Pausing a section timer on the real stack: the production socket server,
 * the real director check and engine store, and the game's real database.
 */
import { afterEach, describe, expect, it } from "vitest";
import { SocketEvents } from "@/socket/socket-events";
import { startTimerStack, type TimerStack } from "@/socket/test/timer-stack";

describe("registerPauseTimerHandler (integration)", () => {
  let t: TimerStack;
  afterEach(async () => {
    await t.stop();
  });

  it("pauses timer and broadcasts timer:sync to the section timer room", async () => {
    t = await startTimerStack();
    const display = await t.watcher();
    const syncs = [t.nextSync(t.director), t.nextSync(display)];

    expect(await t.command(SocketEvents.PAUSE_TIMER)).toEqual({
      success: true,
    });

    const saved = await t.saved();
    expect(saved).toMatchObject({ phase: "play", round: 1, isRunning: false });
    expect(saved!.remainingMs).toBeGreaterThan(0);
    for (const sync of await Promise.all(syncs)) {
      expect(sync).toMatchObject({
        phase: "play",
        round: 1,
        isRunning: false,
        phaseStartedAt: null,
        section: "A",
        remainingMs: saved!.remainingMs,
      });
      expect(sync).toHaveProperty("serverNow");
    }
  });

  it("non-director is silently rejected (no broadcast)", async () => {
    t = await startTimerStack();
    const before = await t.saved();
    const sync = t.nextSync(t.director, 500);

    const ack = await t.command(SocketEvents.PAUSE_TIMER, {
      directorToken: "bad-token",
    });

    expect(ack).toEqual({ success: false, error: "Unauthorized" });
    expect(await sync).toBe("none");
    expect(await t.saved()).toEqual(before);
  });

  it("no-op when engine not found (no broadcast)", async () => {
    t = await startTimerStack({ timer: false });
    const sync = t.nextSync(t.director, 500);

    await t.command(SocketEvents.PAUSE_TIMER);

    expect(await sync).toBe("none");
    expect(await t.saved()).toBeNull();
  });
});
