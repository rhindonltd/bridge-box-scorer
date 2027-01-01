/**
 * Starting (resuming) a section timer on the real stack: the production socket
 * server, the real director check and engine store, and the game's real
 * database.
 */
import { afterEach, describe, expect, it } from "vitest";
import { SocketEvents } from "@/socket/socket-events";
import { startTimerStack, type TimerStack } from "@/socket/test/timer-stack";

describe("registerStartTimerHandler (integration)", () => {
  let t: TimerStack;
  afterEach(async () => {
    await t.stop();
  });

  /** A live timer, paused in round 1's play. */
  async function pausedTimer() {
    t = await startTimerStack();
    await t.command(SocketEvents.PAUSE_TIMER);
  }

  it("starts timer and broadcasts timer:sync to the section timer room", async () => {
    await pausedTimer();
    const display = await t.watcher();
    const syncs = [t.nextSync(t.director), t.nextSync(display)];

    expect(await t.command(SocketEvents.START_TIMER)).toEqual({
      success: true,
    });

    const saved = await t.saved();
    expect(saved).toMatchObject({ phase: "play", round: 1, isRunning: true });
    for (const sync of await Promise.all(syncs)) {
      expect(sync).toMatchObject({
        phase: "play",
        round: 1,
        isRunning: true,
        section: "A",
        phaseStartedAt: saved!.phaseStartedAt,
      });
      expect(sync).toHaveProperty("serverNow");
    }
  });

  it("does not reach a client watching a different section", async () => {
    await pausedTimer();
    const sectionB = await t.watcher("B");
    const sync = t.nextSync(sectionB, 500);

    // Section A is started; the B-watching client must not receive it.
    await t.command(SocketEvents.START_TIMER);

    expect(await sync).toBe("none");
  });

  it("non-director is silently rejected (no broadcast)", async () => {
    await pausedTimer();
    const before = await t.saved();
    const sync = t.nextSync(t.director, 500);

    const ack = await t.command(SocketEvents.START_TIMER, {
      directorToken: "bad-token",
    });

    expect(ack).toEqual({ success: false, error: "Unauthorized" });
    expect(await sync).toBe("none");
    expect(await t.saved()).toEqual(before);
  });

  it("no-op when engine not found (no broadcast)", async () => {
    t = await startTimerStack({ timer: false });
    const sync = t.nextSync(t.director, 500);

    await t.command(SocketEvents.START_TIMER);

    expect(await sync).toBe("none");
    expect(await t.saved()).toBeNull();
  });
});
