/**
 * The Swiss timer lifecycle on the real stack: a three-round Swiss Pairs event
 * started through the real start route (which promotes the configured timer),
 * real draws accepted over the socket, the real engine store and phase
 * scheduler, and real SQLite.
 *
 * The event has a 10-minute break configured after round 1 and after round 3
 * (the last), none after round 2. Countdowns are cut short with the director's
 * adjust control so each phase change happens within seconds.
 *
 * What it pins down, in the order an event runs:
 * - round 1 starts in play (its draw is the start);
 * - the break after round 1 starts by itself when round 1's play ends;
 * - accepting round 2's draw during the break records it and leaves the break
 *   running; a repeated acceptance changes nothing;
 * - a restart during the break keeps both the break and the accepted draw;
 * - the break's end then starts round 2's move, and the move's end its play;
 * - with no break after round 2, its play ends in `awaitingDraw` at 00:00 and
 *   stays there; a reconnecting device reads that;
 * - a shorter event finishes the waiting timer, and lengthening it again keeps
 *   it finished until the next draw, whose acceptance starts the move at once;
 * - the final round's play ends the session (`finished`), with no break, and
 *   it stays finished through a restart, a reconnect, finalising and reopening;
 * - no further draw is accepted, and the round count cannot drop below the
 *   rounds drawn.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  apiRequest,
  confirmBoards,
  routeParams,
} from "@/db/test/route-fixture";
import { startRealStack, type RealStack } from "@/socket/test/real-stack";
import {
  emitWithAck,
  recordEvents,
  sleep,
  waitForEvent,
} from "@/socket/test/socket-helpers";
import { SocketEvents } from "@/socket/socket-events";
import { findTimerState } from "@/db/game/queries/find-timer-state";
import { resumeTimersAtStartup } from "@/services/timer/resume-timers";
import { getAllEngines } from "@/services/timer/engine-store";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import { makeTimerBroadcaster } from "@/socket/broadcast/timer-sync";
import { acceptDrawInTimer } from "@/services/timer/accept-draw-in-timer";
import type { TimerState } from "@/modules/timer";

type Device = Awaited<ReturnType<RealStack["connect"]>>;
type Snapshot = TimerState & { section: string; serverNow: number };

const swissMovement = (rounds: number) => ({
  source: "SWISS" as const,
  swiss: { tables: 3, rounds, boardsPerRound: 2 },
});
/** Enough for a broadcast to reach every connected device. */
const SETTLE_MS = 150;
/** Longer than a countdown cut to 1 s plus the scheduler's 1 s buffer. */
const PHASE_CHANGE_MS = 8_000;

describe("the Swiss timer lifecycle (real stack)", () => {
  let stack: RealStack;
  let director: Device;
  let display: Device;

  beforeAll(async () => {
    stack = await startRealStack({
      movement: swissMovement(3),
      beforeStart: async ({ gameId, directorToken }) => {
        const { PUT } =
          await import("@/app/api/games/[gameId]/sections/[section]/timer/config/route");
        const res = await PUT(
          apiRequest(`/api/games/${gameId}/sections/A/timer/config`, {
            method: "PUT",
            headers: { "x-director-token": directorToken },
            body: {
              boardsPerRound: 2,
              // What the form sends is not the authority: the movement is.
              totalRounds: 9,
              playDuration: 60,
              moveDuration: 30,
              breaks: [
                { afterRound: 1, mode: "duration", durationSeconds: 600 },
                { afterRound: 3, mode: "duration", durationSeconds: 600 },
              ],
            },
          }),
          routeParams({ gameId, section: "A" }),
        );
        expect(res.status).toBe(200);
      },
    });
    [director, display] = await Promise.all([stack.connect(), stack.connect()]);
    await requestState(display);
  });

  afterAll(async () => {
    cancelGameSchedule(stack.gameId, "A");
    await stack.stop();
  });

  function requestState(device: Device) {
    return emitWithAck<{ success: boolean; data: Snapshot | null }>(
      device,
      SocketEvents.REQUEST_STATE_TIMER,
      { gameId: stack.gameId, section: "A" },
    );
  }

  async function command(event: string, extra: Record<string, unknown> = {}) {
    const ack = await emitWithAck<{ success: boolean; error?: string }>(
      director,
      event,
      {
        gameType: "PAIRS",
        gameId: stack.gameId,
        section: "A",
        directorToken: stack.directorToken,
        ...extra,
      },
    );
    await sleep(SETTLE_MS);
    return ack;
  }

  /** Cut the running phase down to about a second left. */
  async function endSoon() {
    const s = (await saved())!;
    const length =
      s.phase === "break"
        ? s.breakDurationMs!
        : (s.phase === "move" ? s.moveDuration : s.playDuration) * 1000;
    const left = length - (Date.now() - s.phaseStartedAt!);
    return command(SocketEvents.ADJUST_TIME_TIMER, {
      deltaSeconds: -Math.floor(left / 1000 - 1),
    });
  }

  /** The first sync the display receives that matches `accept`. */
  function syncWhere(accept: (s: Snapshot) => boolean) {
    return new Promise<Snapshot>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("no matching timer:sync")),
        PHASE_CHANGE_MS,
      );
      const onSync = (s: Snapshot) => {
        if (!accept(s)) return;
        clearTimeout(timer);
        display.off(SocketEvents.TIMER_SYNC, onSync);
        resolve(s);
      };
      display.on(SocketEvents.TIMER_SYNC, onSync);
    });
  }

  /**
   * Results in (unless `withResults` is false), then the director previews
   * and accepts the next draw.
   */
  async function acceptNextDraw(withResults = true) {
    if (withResults) await confirmBoards(stack.gameId);
    const base = {
      gameId: stack.gameId,
      section: "A",
      directorToken: stack.directorToken,
    };
    const preview = await emitWithAck<{
      success: boolean;
      error?: string;
      data: { seating: unknown; sitOutPairId: number | null };
    }>(director, SocketEvents.PREVIEW_NEXT_SWISS_ROUND, base);
    if (!preview.success) return preview;
    const ack = await emitWithAck<{
      success: boolean;
      error?: string;
      data?: { roundNumber: number };
    }>(director, SocketEvents.DRAW_NEXT_SWISS_ROUND, {
      ...base,
      seating: preview.data.seating,
      sitOutPairId: preview.data.sitOutPairId,
    });
    await sleep(SETTLE_MS);
    return ack;
  }

  async function setRounds(rounds: number) {
    const { PUT } =
      await import("@/app/api/games/[gameId]/sections/[section]/movement/route");
    return PUT(
      apiRequest(`/api/games/${stack.gameId}/sections/A/movement`, {
        method: "PUT",
        headers: { "x-director-token": stack.directorToken },
        body: { movement: swissMovement(rounds) },
      }),
      routeParams({ gameId: stack.gameId, section: "A" }),
    );
  }

  /** The Bridge Box restarts: every engine and pending phase change is lost. */
  async function restart() {
    cancelGameSchedule(stack.gameId, "A");
    getAllEngines().clear();
    await resumeTimersAtStartup(makeTimerBroadcaster(stack.io));
  }

  const saved = () => findTimerState(stack.gameId, "A");

  it("round 1 starts in play, with the event's round count from the movement", async () => {
    expect(await saved()).toMatchObject({
      phase: "play",
      round: 1,
      isRunning: true,
      totalRounds: 3,
      requiresDrawBetweenRounds: true,
      drawnRound: 1,
    });
  });

  it("the break after round 1 starts by itself when round 1's play ends", async () => {
    const started = syncWhere((s) => s.phase === "break");
    await endSoon();
    const sync = await started;
    expect(sync).toMatchObject({
      round: 2,
      isRunning: true,
      breakDurationMs: 600_000,
    });
    expect(await saved()).toMatchObject({
      phase: "break",
      round: 2,
      drawnRound: 1,
    });
  }, 15_000);

  it("accepting round 2's draw during the break records it and leaves the break running", async () => {
    const before = (await saved())!;
    const recorded = syncWhere((s) => s.drawnRound === 2);
    expect(await acceptNextDraw()).toMatchObject({
      success: true,
      data: { roundNumber: 2 },
    });
    const sync = await recorded;
    expect(sync).toMatchObject({
      phase: "break",
      round: 2,
      isRunning: true,
      phaseStartedAt: before.phaseStartedAt,
      breakDurationMs: 600_000,
    });
    expect(await saved()).toMatchObject({
      phase: "break",
      phaseStartedAt: before.phaseStartedAt,
      drawnRound: 2,
    });
  });

  it("a repeated acceptance changes nothing and tells nobody", async () => {
    const before = await saved();
    const heard = recordEvents(display, [SocketEvents.TIMER_SYNC]);
    await acceptDrawInTimer(
      stack.gameId,
      "A",
      2,
      makeTimerBroadcaster(stack.io),
    );
    // A second commit while round 2 is unplayed is refused by the draw itself.
    expect(await acceptNextDraw(false)).toEqual({
      success: false,
      error:
        "All results for the current round must be in before drawing the next round.",
    });
    await sleep(SETTLE_MS);
    expect(await saved()).toEqual(before);
    expect(heard.seen).toEqual([]);
  });

  it("a restart during the break keeps the break and the accepted draw", async () => {
    const before = (await saved())!;
    await restart();
    const { data } = await requestState(display);
    expect(data).toMatchObject({
      phase: "break",
      round: 2,
      isRunning: true,
      phaseStartedAt: before.phaseStartedAt,
      drawnRound: 2,
    });
  });

  it("the break's end starts round 2's move (its draw was accepted), and the move's end its play", async () => {
    const moving = syncWhere((s) => s.phase === "move");
    await endSoon();
    const move = await moving;
    expect(move).toMatchObject({ round: 2, isRunning: true });
    expect(move.serverNow - move.phaseStartedAt!).toBeLessThan(2_000);
    const playing = syncWhere((s) => s.phase === "play");
    await endSoon();
    expect(await playing).toMatchObject({ round: 2, isRunning: true });
  }, 20_000);

  it("with no break after round 2, its play ends in awaitingDraw at 00:00, and stays there", async () => {
    const waiting = syncWhere((s) => s.phase === "awaitingDraw");
    await endSoon();
    expect(await waiting).toMatchObject({
      round: 2,
      isRunning: false,
      remainingMs: null,
      phaseStartedAt: null,
    });
    await sleep(2_500);
    expect(await saved()).toMatchObject({ phase: "awaitingDraw", round: 2 });
    // A device that reconnects reads the wait.
    display.disconnect();
    display.connect();
    await waitForEvent(display, SocketEvents.CONNECT).catch(() => undefined);
    expect((await requestState(display)).data).toMatchObject({
      phase: "awaitingDraw",
      round: 2,
    });
  }, 20_000);

  it("a shorter event finishes the waiting timer; lengthening it keeps it finished", async () => {
    const finished = syncWhere((s) => s.phase === "finished");
    expect((await setRounds(2)).status).toBe(200);
    expect(await finished).toMatchObject({ round: 2, totalRounds: 2 });
    expect((await setRounds(3)).status).toBe(200);
    await sleep(SETTLE_MS);
    expect(await saved()).toMatchObject({ phase: "finished", totalRounds: 3 });
  });

  it("accepting round 3's draw then starts its move countdown at once", async () => {
    const moving = syncWhere((s) => s.phase === "move");
    expect(await acceptNextDraw()).toMatchObject({
      success: true,
      data: { roundNumber: 3 },
    });
    const move = await moving;
    expect(move).toMatchObject({ round: 3, isRunning: true, drawnRound: 3 });
    expect(move.serverNow - move.phaseStartedAt!).toBeLessThan(1_000);
  });

  it("the final round's play ends the session, with no break though one is configured after it", async () => {
    await command(SocketEvents.NEXT_ROUND_TIMER);
    expect(await saved()).toMatchObject({
      phase: "play",
      round: 3,
      isRunning: true,
    });
    const finished = syncWhere((s) => s.phase === "finished");
    await endSoon();
    expect(await finished).toMatchObject({ round: 3, isRunning: false });
    await sleep(2_500);
    expect(await saved()).toMatchObject({ phase: "finished", round: 3 });
  }, 20_000);

  it("a finished session stays finished through a restart, a reconnect, finalising and reopening", async () => {
    const before = await saved();
    await restart();
    expect((await requestState(display)).data).toMatchObject({
      phase: "finished",
    });
    await confirmBoards(stack.gameId);
    const route = await import("@/app/api/games/[gameId]/finalise/route");
    for (const method of ["POST", "DELETE"] as const) {
      const res = await route[method](
        apiRequest(`/api/games/${stack.gameId}/finalise`, {
          method,
          headers: { "x-director-token": stack.directorToken },
        }),
        routeParams({ gameId: stack.gameId }),
      );
      expect(res.status).toBe(200);
      expect(await saved()).toEqual(before);
    }
  });

  it("no further draw is accepted, and the round count cannot drop below the rounds drawn", async () => {
    const before = await saved();
    expect(await acceptNextDraw()).toEqual({
      success: false,
      error: "All rounds have already been drawn.",
    });
    const res = await setRounds(2);
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({
      error:
        "3 rounds have already been drawn, so the event cannot have fewer.",
    });
    expect(await saved()).toEqual(before);
  });
});
