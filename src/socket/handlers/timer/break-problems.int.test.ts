/**
 * The break problems every `timer:sync` carries, computed from the real
 * engine's state on the real stack. A director's pause is the broadcast that
 * carries them here.
 */
import { afterEach, describe, expect, it } from "vitest";
import { SocketEvents } from "@/socket/socket-events";
import { startTimerStack, type TimerStack } from "@/socket/test/timer-stack";

describe("timer break-problem broadcast (integration)", () => {
  let t: TimerStack;
  afterEach(async () => {
    await t.stop();
  });

  it("broadcasts an empty breakProblems array for a valid duration break", async () => {
    t = await startTimerStack({
      config: {
        breaks: [{ afterRound: 1, mode: "duration", durationSeconds: 600 }],
      },
    });
    const sync = t.nextSync(t.director);

    await t.command(SocketEvents.PAUSE_TIMER);

    const payload = (await sync) as { breakProblems?: unknown[] };
    expect(payload.breakProblems).toEqual([]);
  });

  it("broadcasts a breakProblem when a resume-time break resumes before play can finish", async () => {
    // Round 1 play is 420s, but the break after round 1 is set to resume only
    // 10s from now: impossible, so it must be flagged.
    t = await startTimerStack({
      config: {
        breaks: [
          {
            afterRound: 1,
            mode: "resumeTime",
            resumeAtMs: Date.now() + 10_000,
          },
        ],
      },
    });
    const sync = t.nextSync(t.director);

    await t.command(SocketEvents.PAUSE_TIMER);

    const payload = (await sync) as {
      breakProblems?: Array<{ afterRound: number; overrunMs: number }>;
    };
    expect(payload.breakProblems).toHaveLength(1);
    expect(payload.breakProblems![0].afterRound).toBe(1);
    expect(payload.breakProblems![0].overrunMs).toBeGreaterThan(0);
  });
});
