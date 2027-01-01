/**
 * A Swiss timer catching up with a draw it missed, on the real stack: real
 * draws accepted over the socket, the production socket server, the real
 * engine store and phase scheduler, and real SQLite.
 *
 * The draw is the authority: it is committed with its round's boards. Here
 * the timer's own record of it fails to save (SQLite refuses the timer's
 * writes while the draw itself commits), and the timer then recovers the
 * transition from the boards, without the draw being accepted again:
 * - the director's Start on a timer waiting for the draw starts its move;
 * - the end of a break during which the draw was made starts its move;
 * - a restart starts the move of a draw the timer had not recorded;
 * - none of them resets a running countdown or starts a round twice;
 * - a finished session stays finished, and non-Swiss timers are unaffected.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  confirmBoards,
  apiRequest,
  routeParams,
} from "@/db/test/route-fixture";
import { clearEngine } from "@/services/timer/engine-store";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import { clearSectionTimer } from "@/services/timer/clear-section-timer";
import { resumeTimersAtStartup } from "@/services/timer/resume-timers";
import { makeTimerBroadcaster } from "@/socket/broadcast/timer-sync";
import { acceptDrawInTimer } from "@/services/timer/accept-draw-in-timer";
import { SocketEvents } from "@/socket/socket-events";
import { emitWithAck, recordEvents, sleep } from "@/socket/test/socket-helpers";
import {
  allowTimerSaves,
  failTimerSaves,
  startTimerStack,
  type TimerStack,
} from "@/socket/test/timer-stack";
import type { TimerState } from "@/modules/timer";

const swiss = (rounds: number) => ({
  source: "SWISS" as const,
  swiss: { tables: 3, rounds, boardsPerRound: 2 },
});
/** Longer than a 1 s countdown plus the scheduler's 1 s buffer. */
const PHASE_CHANGE_MS = 3_000;
/** Long enough for a broadcast that is coming to arrive. */
const SETTLE_MS = 150;

describe("a Swiss timer recovering a draw it missed (real stack)", () => {
  let t: TimerStack;
  afterEach(async () => {
    // Remove this game's timer, so a later restart finds only its own.
    await clearSectionTimer(t.gameId, "A");
    await t.stop();
  });

  /** A three-round Swiss event; `breakAfter1` adds a break after round 1. */
  function swissEvent(breakAfter1 = false) {
    return startTimerStack({
      movement: swiss(3),
      config: breakAfter1
        ? {
            breaks: [{ afterRound: 1, mode: "duration", durationSeconds: 600 }],
          }
        : {},
    });
  }

  /** Cut the running phase to about a second left, and let it end. */
  async function runOut() {
    const s = (await t.saved())!;
    const length =
      s.phase === "break"
        ? s.breakDurationMs!
        : (s.phase === "move" ? s.moveDuration : s.playDuration) * 1000;
    const left = length - (Date.now() - s.phaseStartedAt!);
    await t.command(SocketEvents.ADJUST_TIME_TIMER, {
      deltaSeconds: -Math.floor(left / 1000 - 1),
    });
    await sleep(PHASE_CHANGE_MS);
  }

  /** Round 1's results are in; the director previews and accepts round 2. */
  async function acceptRound2() {
    await confirmBoards(t.gameId);
    const base = {
      gameId: t.gameId,
      section: "A",
      directorToken: t.stack.directorToken,
    };
    const preview = await emitWithAck(
      t.director,
      SocketEvents.PREVIEW_NEXT_SWISS_ROUND,
      base,
    );
    const ack = await emitWithAck(
      t.director,
      SocketEvents.DRAW_NEXT_SWISS_ROUND,
      {
        ...base,
        seating: preview.data.seating,
        sitOutPairId: preview.data.sitOutPairId,
      },
    );
    await sleep(SETTLE_MS);
    return ack;
  }

  /** Round 2 drawn while the timer's record of it cannot be saved. */
  async function drawRound2MissedByTimer() {
    failTimerSaves(t.gameId);
    expect(await acceptRound2()).toMatchObject({
      success: true,
      data: { roundNumber: 2 },
    });
    allowTimerSaves(t.gameId);
  }

  /** The Bridge Box restarts: every engine and pending phase change is lost. */
  async function restart() {
    cancelGameSchedule(t.gameId, "A");
    clearEngine(t.gameId, "A");
    await resumeTimersAtStartup(makeTimerBroadcaster(t.stack.io));
  }

  const moveOfRound2 = {
    phase: "move",
    round: 2,
    drawnRound: 2,
    isRunning: true,
  };

  it("Start recovers a draw made while the timer was waiting for it", async () => {
    t = await swissEvent();
    await runOut();
    const waiting = (await t.saved())!;
    expect(waiting).toMatchObject({
      phase: "awaitingDraw",
      round: 1,
      drawnRound: 1,
    });

    await drawRound2MissedByTimer();
    // The draw is made, but the timer still waits for it.
    expect(await t.saved()).toEqual(waiting);

    const sync = t.nextSync(t.director);
    expect(await t.command(SocketEvents.START_TIMER)).toEqual({
      success: true,
    });

    expect(await t.saved()).toMatchObject(moveOfRound2);
    expect(await sync).toMatchObject(moveOfRound2);
  });

  it("the end of a break starts the move of a draw made during it", async () => {
    t = await swissEvent(true);
    await runOut();
    expect(await t.saved()).toMatchObject({
      phase: "break",
      round: 2,
      drawnRound: 1,
    });

    await drawRound2MissedByTimer();
    // The break carries on, unaware of the draw.
    expect(await t.saved()).toMatchObject({
      phase: "break",
      round: 2,
      drawnRound: 1,
    });

    await runOut();

    expect(await t.saved()).toMatchObject(moveOfRound2);
    expect((await t.requestState(t.director)).data).toMatchObject(moveOfRound2);
  });

  it("a restart starts the move of a draw the timer had not recorded", async () => {
    t = await swissEvent();
    await runOut();
    await drawRound2MissedByTimer();
    const heard = recordEvents(t.director, [SocketEvents.TIMER_SYNC]);

    await restart();

    expect(await t.saved()).toMatchObject(moveOfRound2);
    await sleep(SETTLE_MS);
    expect(heard.seen.at(-1)?.payload).toMatchObject(moveOfRound2);
  });

  it("does not reset a running countdown or start the round twice", async () => {
    t = await swissEvent();
    await runOut();
    await drawRound2MissedByTimer();
    await t.command(SocketEvents.START_TIMER);
    const started = (await t.saved())!;
    expect(started).toMatchObject(moveOfRound2);

    // Everything that reconciles, again: Start, the draw told to the timer
    // again, and a restart.
    await t.command(SocketEvents.START_TIMER);
    await acceptDrawInTimer(t.gameId, "A", 2, makeTimerBroadcaster(t.stack.io));
    await restart();

    expect(await t.saved()).toEqual(started);
  });

  it("keeps waiting, as saved, when the recovery cannot be saved either, and recovers once it can", async () => {
    t = await swissEvent();
    await runOut();
    const waiting = (await t.saved())!;
    await drawRound2MissedByTimer();
    failTimerSaves(t.gameId);

    expect(await t.command(SocketEvents.START_TIMER)).toEqual({
      success: false,
      error: "Internal error",
    });
    expect(await t.saved()).toEqual(waiting);
    expect((await t.requestState(t.director)).data).toMatchObject(waiting);

    allowTimerSaves(t.gameId);
    await t.command(SocketEvents.START_TIMER);
    expect(await t.saved()).toMatchObject(moveOfRound2);
  });

  it("does not bring back a timer cleared after the draw it missed", async () => {
    t = await swissEvent();
    await runOut();
    await drawRound2MissedByTimer();
    // The section's timer is removed (as a movement change does).
    await clearSectionTimer(t.gameId, "A");

    await restart();
    await t.command(SocketEvents.START_TIMER);

    expect(await t.saved()).toBeNull();
    expect((await t.requestState(t.director)).data).toBeNull();
  });

  it("does not restart a finished session", async () => {
    t = await swissEvent();
    await runOut();
    // The event is cut to the one round played: the waiting timer finishes.
    const { PUT } =
      await import("@/app/api/games/[gameId]/sections/[section]/movement/route");
    const res = await PUT(
      apiRequest(`/api/games/${t.gameId}/sections/A/movement`, {
        method: "PUT",
        headers: { "x-director-token": t.stack.directorToken },
        body: { movement: swiss(1) },
      }),
      routeParams({ gameId: t.gameId, section: "A" }),
    );
    expect(res.status).toBe(200);
    const finished = (await t.saved())!;
    expect(finished).toMatchObject({ phase: "finished", round: 1 });

    await t.command(SocketEvents.START_TIMER);
    await restart();
    await sleep(PHASE_CHANGE_MS);

    expect(await t.saved()).toEqual(finished);
  });

  it("leaves a non-Swiss timer as it was", async () => {
    t = await startTimerStack();
    await t.command(SocketEvents.PAUSE_TIMER);
    // Start resumes it where it stopped, a restart carries it on, and its
    // play still ends in the move into round 2.
    await t.command(SocketEvents.START_TIMER);
    const running = (await t.saved())!;
    expect(running).toMatchObject({ phase: "play", round: 1, isRunning: true });
    // Never given a drawn round.
    expect(running.drawnRound).toBeUndefined();
    await restart();
    expect(await t.saved()).toEqual(running);
    await runOut();
    expect(await t.saved()).toMatchObject({
      phase: "move",
      round: 2,
    } satisfies Partial<TimerState>);
  });
});
