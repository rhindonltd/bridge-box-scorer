/**
 * A timer screen's snapshot request on the real stack: the production socket
 * server, the real engine store and the game's real database.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  startTimerStack,
  TIMER_CONFIG,
  type TimerStack,
} from "@/socket/test/timer-stack";

describe("registerRequestStateHandler (integration)", () => {
  let t: TimerStack;
  afterEach(async () => {
    await t.stop();
  });

  it("acks a success response with null data when no timer exists", async () => {
    t = await startTimerStack({ timer: false });
    const device = await t.stack.connect();

    expect(await t.requestState(device)).toEqual({
      success: true,
      data: null,
    });
  });

  it("acks the current snapshot after the timer is created", async () => {
    // The game's start promoted the configured timer: round 1's play.
    t = await startTimerStack();
    const device = await t.stack.connect();

    const response = await t.requestState(device);

    expect(response.success).toBe(true);
    expect(response.data).toMatchObject({
      ...(await t.saved()),
      phase: "play",
      round: 1,
      totalRounds: TIMER_CONFIG.totalRounds,
      playDuration: TIMER_CONFIG.playDuration,
      isRunning: true,
      section: "A",
    });
    expect(response.data).toHaveProperty("serverNow");
    expect(response.data).toHaveProperty("breakProblems");
  });
});
