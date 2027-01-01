// @vitest-environment node
/**
 * Finalising a game pauses its timers, on the real stack: the production
 * Socket.IO server, real SQLite, the real engine store and phase scheduler,
 * and the finalise routes in the same process.
 *
 * Two section timers run (A and B); devices watch each, and one drops its
 * connection across the finalise. What it pins down:
 * - finalising pauses every running section timer, saves the time each had
 *   left, and tells each section's timer room;
 * - a paused timer's pending phase change never happens;
 * - a device that was offline reads the paused timer on reconnect;
 * - while the game is finalised the director cannot restart a timer;
 * - reopening leaves every timer paused, and tells nobody; the director
 *   resumes one explicitly;
 * - without a socket server the timers are still paused and saved.
 *
 * The started test game has one section (A), so section B's timer is saved
 * through the config route for a section letter of its own: the timer code
 * keys everything on the section letter.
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
import { findTimerState } from "@/db/games/queries/find-timer-state";
import { promoteTimerAtGameStart } from "@/services/timer/promote-timer";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import { makeTimerBroadcaster } from "@/socket/handlers/timer/broadcast-timer";
import { FINALISED_MESSAGE } from "@/lib/finalised-message";
import type { TimerState } from "@/modules/timer";

type Device = Awaited<ReturnType<RealStack["connect"]>>;
type Snapshot = TimerState & { section: string; serverNow: number };

/**
 * Longer than section B's phase once it is cut to 2 s just before the
 * finalise, plus the scheduler's 1 s buffer.
 */
const PHASE_CHANGE_MS = 3_600;
/** Enough for a broadcast to reach every connected device. */
const SETTLE_MS = 150;

describe("finalising a game pauses its timers (real stack)", () => {
  let stack: RealStack;
  let director: Device;
  let displayA: Device;
  let phoneB: Device;
  let tabletA: Device;

  beforeAll(async () => {
    stack = await startRealStack();
    [director, displayA, phoneB, tabletA] = await Promise.all([
      stack.connect(),
      stack.connect(),
      stack.connect(),
      stack.connect(),
    ]);
    for (const section of ["A", "B"]) await configure(section, 60);
    await promoteTimerAtGameStart(stack.gameId, makeTimerBroadcaster(stack.io));
    for (const [device, section] of [
      [displayA, "A"],
      [tabletA, "A"],
      [phoneB, "B"],
    ] as const) {
      expect((await requestState(device, section)).data).toMatchObject({
        isRunning: true,
      });
    }
    await confirmBoards(stack.gameId);
  });

  afterAll(async () => {
    for (const section of ["A", "B"]) cancelGameSchedule(stack.gameId, section);
    await stack.stop();
  });

  function requestState(device: Device, section: string) {
    return emitWithAck<{ success: boolean; data: Snapshot | null }>(
      device,
      SocketEvents.REQUEST_STATE_TIMER,
      { gameId: stack.gameId, section },
    );
  }

  async function configure(section: string, playDuration: number) {
    const { PUT } =
      await import("@/app/api/games/[gameId]/sections/[section]/timer/config/route");
    const res = await PUT(
      apiRequest(
        `/api/games/${stack.gameId}/sections/${section}/timer/config`,
        {
          method: "PUT",
          headers: { "x-director-token": stack.directorToken },
          body: {
            boardsPerRound: 2,
            totalRounds: 3,
            playDuration,
            moveDuration: 1,
          },
        },
      ),
      routeParams({ gameId: stack.gameId, section }),
    );
    expect(res.status).toBe(200);
  }

  async function finalise(method: "POST" | "DELETE") {
    const route = await import("@/app/api/games/[gameId]/finalise/route");
    const res = await route[method](
      apiRequest(`/api/games/${stack.gameId}/finalise`, {
        method,
        headers: { "x-director-token": stack.directorToken },
      }),
      routeParams({ gameId: stack.gameId }),
    );
    expect(res.status).toBe(200);
  }

  function timerCommand(event: string, section: string) {
    return emitWithAck<{ success: boolean; error?: string }>(director, event, {
      gameType: "PAIRS",
      gameId: stack.gameId,
      section,
      directorToken: stack.directorToken,
    });
  }

  const saved = (section: string) => findTimerState(stack.gameId, section);

  it("pauses every running section timer, saves the time left, and tells each timer room", async () => {
    // Section B is about to change phase (2 s left) when the game is finalised.
    expect(
      await emitWithAck(director, SocketEvents.ADJUST_TIME_TIMER, {
        gameType: "PAIRS",
        gameId: stack.gameId,
        section: "B",
        directorToken: stack.directorToken,
        deltaSeconds: -58,
      }),
    ).toMatchObject({ success: true });
    tabletA.disconnect();
    await sleep(SETTLE_MS);
    const onA = waitForEvent(
      displayA,
      SocketEvents.TIMER_SYNC,
    ) as Promise<Snapshot>;
    const onB = waitForEvent(
      phoneB,
      SocketEvents.TIMER_SYNC,
    ) as Promise<Snapshot>;
    await finalise("POST");
    const [a, b] = await Promise.all([onA, onB]);
    expect(a).toMatchObject({
      section: "A",
      isRunning: false,
      phaseStartedAt: null,
    });
    expect(b).toMatchObject({
      section: "B",
      isRunning: false,
      phaseStartedAt: null,
    });
    expect(a.remainingMs).toBeGreaterThan(50_000);
    expect(await saved("A")).toMatchObject({
      isRunning: false,
      remainingMs: a.remainingMs,
    });
    expect(await saved("B")).toMatchObject({
      isRunning: false,
      remainingMs: b.remainingMs,
    });
  });

  it("the paused timers' pending phase changes never happen", async () => {
    const before = await saved("B");
    await sleep(PHASE_CHANGE_MS);
    expect(await saved("B")).toEqual(before);
    expect(before).toMatchObject({ phase: "play", round: 1 });
  }, 10_000);

  it("a device that was offline reads the paused timer on reconnect", async () => {
    tabletA.connect();
    await waitForEvent(tabletA, SocketEvents.CONNECT).catch(() => undefined);
    const { data } = await requestState(tabletA, "A");
    expect(data).toMatchObject({
      isRunning: false,
      remainingMs: (await saved("A"))!.remainingMs,
    });
  });

  it("while finalised the director cannot restart a timer", async () => {
    const before = await saved("A");
    expect(await timerCommand(SocketEvents.START_TIMER, "A")).toEqual({
      success: false,
      error: FINALISED_MESSAGE,
    });
    expect(await saved("A")).toEqual(before);
  });

  it("reopening leaves every timer paused and tells no timer room", async () => {
    const before = { A: await saved("A"), B: await saved("B") };
    const heard = [displayA, tabletA, phoneB].map((d) =>
      recordEvents(d, [SocketEvents.TIMER_SYNC]),
    );
    await finalise("DELETE");
    await sleep(SETTLE_MS);
    expect(await saved("A")).toEqual(before.A);
    expect(await saved("B")).toEqual(before.B);
    for (const h of heard) expect(h.seen).toEqual([]);
  });

  it("the director resumes a timer explicitly, from where it stopped", async () => {
    const left = (await saved("A"))!.remainingMs!;
    const sync = waitForEvent(
      displayA,
      SocketEvents.TIMER_SYNC,
    ) as Promise<Snapshot>;
    expect(await timerCommand(SocketEvents.START_TIMER, "A")).toEqual({
      success: true,
      data: undefined,
    });
    const s = await sync;
    expect(s).toMatchObject({ isRunning: true, remainingMs: null });
    expect(60_000 - (s.serverNow - s.phaseStartedAt!)).toBeGreaterThanOrEqual(
      left - 1_000,
    );
    // Section B stays paused until it is resumed too.
    expect(await saved("B")).toMatchObject({ isRunning: false });
  });

  it("without a socket server, finalising still pauses and saves the timers", async () => {
    expect(await saved("A")).toMatchObject({ isRunning: true });
    const holder = globalThis as { __bridgeBoxIO?: unknown };
    const server = holder.__bridgeBoxIO;
    holder.__bridgeBoxIO = null;
    try {
      await finalise("POST");
    } finally {
      holder.__bridgeBoxIO = server;
    }
    expect(await saved("A")).toMatchObject({
      isRunning: false,
      phaseStartedAt: null,
    });
    expect((await requestState(displayA, "A")).data).toMatchObject({
      isRunning: false,
    });
  });
});
