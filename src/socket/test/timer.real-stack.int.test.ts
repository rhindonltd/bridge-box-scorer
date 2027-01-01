// @vitest-environment node
/**
 * The bridge session timer on the real stack: the production Socket.IO server
 * with every handler, real SQLite, the real engine store and phase scheduler,
 * and the HTTP routes in the same process.
 *
 * The timer is the one screen state pushed as a snapshot (`timer:sync`) rather
 * than read over HTTP after `game:changed`. What this pins down:
 * - the lifecycle: a configured timer promoted at the start, pause, resume,
 *   the phase change the scheduler makes, next / previous / restart / adjust;
 * - several devices watching one timer all see each change;
 * - a device that misses updates while disconnected gets the current snapshot
 *   when it asks again on reconnect (including "there is no timer");
 * - the saved state always matches what devices are told;
 * - a movement change removes the timer, with or without a socket server, and
 *   the phase change that was pending cannot bring it back;
 * - a restart: running timers carry on from their saved clock;
 * - isolation: timer events go only to the timer room, and `game:changed`
 *   never carries timer state.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiRequest, routeParams } from "@/db/test/route-fixture";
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
import { resumeTimersAtStartup } from "@/services/timer/resume-timers";
import { getAllEngines } from "@/services/timer/game-store";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import { makeTimerBroadcaster } from "@/socket/handlers/timer/broadcast-timer";
import type { TimerState } from "@/modules/timer";

type Device = Awaited<ReturnType<RealStack["connect"]>>;
type Snapshot = TimerState & { section: string; serverNow: number };

/** One scheduled phase change: the phase (1 s) plus the scheduler's 1 s buffer. */
const PHASE_CHANGE_MS = 2_600;
/** Enough for a broadcast to reach every connected device. */
const SETTLE_MS = 100;

describe("the session timer on the real stack", () => {
  let stack: RealStack;
  let director: Device;
  let display: Device;
  let phone: Device;
  let gameWatcher: Device;

  beforeAll(async () => {
    stack = await startRealStack();
    [director, display, phone, gameWatcher] = await Promise.all([
      stack.connect(),
      stack.connect(),
      stack.connect(),
      stack.connect(),
    ]);
    // A device on another screen: in the game's room, not the timer's.
    await emitWithAck(gameWatcher, SocketEvents.JOIN_GAME, {
      gameId: stack.gameId,
    });
  });

  afterAll(async () => {
    cancelGameSchedule(stack.gameId, "A");
    await stack.stop();
  });

  /** What a timer screen does on mount and on reconnect. */
  function requestState(device: Device) {
    return emitWithAck<{ success: boolean; data: Snapshot | null }>(
      device,
      SocketEvents.REQUEST_STATE_TIMER,
      { gameId: stack.gameId, section: "A" },
    );
  }

  /**
   * A director timer command, acknowledged. The sync it causes reaches the
   * director before its acknowledgement, but the other devices after it (each
   * socket has its own order), so it waits a moment for those too: a test's
   * next listener then hears the next change, not this one.
   */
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

  /** Start listening on every timer device for their next sync. */
  function nextSyncs() {
    return Promise.all([director, display, phone].map((d) => syncOn(d)));
  }

  /** The next sync `device` receives (a phase change can take ~2 s). */
  function syncOn(device: Device) {
    return waitForEvent(
      device,
      SocketEvents.TIMER_SYNC,
      8_000,
    ) as Promise<Snapshot>;
  }

  /** The first sync `device` receives from now on that matches `accept`. */
  function syncWhere(device: Device, accept: (s: Snapshot) => boolean) {
    return new Promise<Snapshot>((resolve) => {
      const onSync = (s: Snapshot) => {
        if (!accept(s)) return;
        device.off(SocketEvents.TIMER_SYNC, onSync);
        resolve(s);
      };
      device.on(SocketEvents.TIMER_SYNC, onSync);
    });
  }

  const saved = () => findTimerState(stack.gameId, "A");

  /** The director saves a timer configuration (the setup screen). */
  async function configure(playDuration: number, moveDuration: number) {
    const { PUT } =
      await import("@/app/api/games/[gameId]/sections/[section]/timer/config/route");
    const res = await PUT(
      apiRequest(`/api/games/${stack.gameId}/sections/A/timer/config`, {
        method: "PUT",
        headers: { "x-director-token": stack.directorToken },
        body: { boardsPerRound: 2, totalRounds: 3, playDuration, moveDuration },
      }),
      routeParams({ gameId: stack.gameId, section: "A" }),
    );
    expect(res.status).toBe(200);
  }

  /** The director changes the section's movement (HTTP). */
  async function changeMovement(rounds: number) {
    const { PUT } =
      await import("@/app/api/games/[gameId]/sections/[section]/movement/route");
    const res = await PUT(
      apiRequest(`/api/games/${stack.gameId}/sections/A/movement`, {
        method: "PUT",
        headers: { "x-director-token": stack.directorToken },
        body: {
          movement: {
            source: "MITCHELL",
            mitchell: { tables: 3, rounds, boardsPerRound: 2 },
          },
        },
      }),
      routeParams({ gameId: stack.gameId, section: "A" }),
    );
    expect(res.status).toBe(200);
  }

  describe("its lifecycle, seen by several devices", () => {
    it("a configured timer: every watching device gets it, not yet running", async () => {
      for (const d of [director, display, phone]) {
        expect(await requestState(d)).toEqual({ success: true, data: null });
      }
      const syncs = nextSyncs();
      await configure(60, 1);
      for (const sync of await syncs) {
        expect(sync).toMatchObject({
          section: "A",
          phase: null,
          isRunning: false,
        });
      }
    });

    it("the start promotes it: running in round 1's play, saved and told alike", async () => {
      const syncs = nextSyncs();
      await promoteTimerAtGameStart(
        stack.gameId,
        makeTimerBroadcaster(stack.io),
      );
      const state = await saved();
      expect(state).toMatchObject({ phase: "play", round: 1, isRunning: true });
      for (const sync of await syncs) {
        expect(sync).toMatchObject({
          phase: "play",
          round: 1,
          isRunning: true,
          phaseStartedAt: state!.phaseStartedAt,
        });
      }
    });

    it("pause: stopped with the time left, and no phase change happens", async () => {
      const syncs = nextSyncs();
      expect(await command(SocketEvents.PAUSE_TIMER)).toEqual({
        success: true,
        data: undefined,
      });
      const [sync] = await syncs;
      expect(sync).toMatchObject({ isRunning: false, phaseStartedAt: null });
      expect(sync.remainingMs).toBeGreaterThan(50_000);
      expect(await saved()).toMatchObject({
        isRunning: false,
        remainingMs: sync.remainingMs,
      });
    });

    it("resume: running again from where it stopped", async () => {
      const paused = (await saved())!.remainingMs!;
      const syncs = nextSyncs();
      expect(await command(SocketEvents.START_TIMER)).toMatchObject({
        success: true,
      });
      const [sync] = await syncs;
      expect(sync).toMatchObject({ isRunning: true, remainingMs: null });
      const elapsed = sync.serverNow - sync.phaseStartedAt!;
      expect(60_000 - elapsed).toBeGreaterThanOrEqual(paused - 1_000);
    });

    it("adjust: time taken off the running phase, for every device", async () => {
      const syncs = nextSyncs();
      expect(
        await command(SocketEvents.ADJUST_TIME_TIMER, { deltaSeconds: -59 }),
      ).toMatchObject({ success: true });
      for (const sync of await syncs) {
        const left = 60_000 - (sync.serverNow - sync.phaseStartedAt!);
        expect(left).toBeLessThanOrEqual(1_500);
      }
    });

    it("the scheduler moves it on when the phase ends: round 2's move, saved and told", async () => {
      const syncs = nextSyncs();
      const [sync] = await syncs;
      expect(sync).toMatchObject({ phase: "move", round: 2, isRunning: true });
      expect(await saved()).toMatchObject({ phase: "move", round: 2 });
    }, 10_000);

    it("restart (previous with restart) resets the phase to its full length, stopped", async () => {
      await command(SocketEvents.PAUSE_TIMER);
      const syncs = nextSyncs();
      await command(SocketEvents.PREVIOUS_TIMER, { restart: true });
      const [sync] = await syncs;
      expect(sync).toMatchObject({
        phase: "move",
        round: 2,
        isRunning: false,
        remainingMs: 1_000,
      });
    });

    it("next and previous step the phases, and the saved state follows", async () => {
      await command(SocketEvents.NEXT_ROUND_TIMER);
      expect(await saved()).toMatchObject({ phase: "play", round: 2 });
      await command(SocketEvents.PREVIOUS_TIMER);
      expect(await saved()).toMatchObject({ phase: "move", round: 2 });
      await command(SocketEvents.NEXT_ROUND_TIMER);
      expect(await saved()).toMatchObject({ phase: "play", round: 2 });
    });

    it("a command for another game's timer is refused and changes nothing", async () => {
      const before = await saved();
      expect(
        await emitWithAck(director, SocketEvents.PAUSE_TIMER, {
          gameType: "PAIRS",
          gameId: stack.gameId,
          section: "A",
          directorToken: "not-the-director",
        }),
      ).toEqual({ success: false, error: "Unauthorized" });
      expect(await saved()).toEqual(before);
    });
  });

  describe("a device that drops its connection", () => {
    it("is sent nothing it missed, and the snapshot it asks for on reconnect is current", async () => {
      const got = recordEvents(phone, [SocketEvents.TIMER_SYNC]);
      phone.disconnect();
      await sleep(100);
      await command(SocketEvents.ADJUST_TIME_TIMER, { deltaSeconds: 30 });
      phone.connect();
      await waitForEvent(phone, SocketEvents.CONNECT).catch(() => undefined);
      await sleep(100);
      expect(got.seen).toEqual([]);
      const { data } = await requestState(phone);
      const now = await saved();
      expect(data).toMatchObject({
        phase: now!.phase,
        round: now!.round,
        isRunning: now!.isRunning,
        remainingMs: now!.remainingMs,
      });
      // Back in the timer room: later changes reach it again.
      const sync = syncOn(phone);
      await command(SocketEvents.ADJUST_TIME_TIMER, { deltaSeconds: 5 });
      expect((await sync).remainingMs).toBe(now!.remainingMs! + 5_000);
    });
  });

  describe("isolation from game:changed", () => {
    it("timer events go only to the timer room, and game:changed carries no timer state", async () => {
      const heard = recordEvents(gameWatcher, [
        SocketEvents.TIMER_SYNC,
        SocketEvents.TIMER_CLEARED,
        SocketEvents.GAME_CHANGED,
      ]);
      const onTimerScreen = recordEvents(display, [SocketEvents.GAME_CHANGED]);
      await command(SocketEvents.ADJUST_TIME_TIMER, { deltaSeconds: 5 });
      const board = stack.groups[0][0];
      await stack.submit(director, board.ns, board, "3NTN=");
      const ew = await stack.connect();
      await stack.submit(ew, board.ew, board, "3NTN=");
      await sleep(150);
      // A timer change tells the game's other screens nothing...
      expect(
        heard.seen.filter((s) => s.event !== SocketEvents.GAME_CHANGED),
      ).toEqual([]);
      // ...and a result tells them only what changed, never the timer.
      expect(heard.seen.map((s) => s.payload)).toEqual([
        { gameId: stack.gameId, topics: ["results"], sections: ["A"] },
      ]);
      // The timer screen is not in the game's room through its timer.
      expect(onTimerScreen.seen).toEqual([]);
      ew.disconnect();
    });
  });

  describe("a restart of the Bridge Box", () => {
    it("a running timer carries on from its saved clock", async () => {
      await command(SocketEvents.START_TIMER);
      const before = (await saved())!;
      expect(before.isRunning).toBe(true);
      // The process goes: every in-memory engine and pending phase change.
      cancelGameSchedule(stack.gameId, "A");
      getAllEngines().clear();
      await resumeTimersAtStartup(makeTimerBroadcaster(stack.io));
      const { data } = await requestState(display);
      expect(data).toMatchObject({
        phase: before.phase,
        round: before.round,
        isRunning: true,
        phaseStartedAt: before.phaseStartedAt,
      });
      await command(SocketEvents.PAUSE_TIMER);
    });
  });

  describe("a movement change", () => {
    it("removes the timer: saved state, engine and pending phase change, and tells the timer room", async () => {
      await command(SocketEvents.PREVIOUS_TIMER, { restart: true });
      // Running again; every device has that sync before the change (a sync
      // reaches each device after the director's own acknowledgement).
      const started = Promise.all(
        [display, phone].map((d) => syncWhere(d, (s) => s.isRunning)),
      );
      await command(SocketEvents.START_TIMER);
      await started;
      const cleared = Promise.all(
        [display, phone].map(
          (d) =>
            waitForEvent(d, SocketEvents.TIMER_CLEARED) as Promise<{
              section: string;
            }>,
        ),
      );
      const syncs = recordEvents(display, [SocketEvents.TIMER_SYNC]);
      await changeMovement(2);
      for (const payload of await cleared) {
        expect(payload).toEqual({ section: "A" });
      }
      expect(await saved()).toBeNull();
      expect((await requestState(display)).data).toBeNull();
      // The phase change that was pending when the timer was removed does not
      // write it back or announce it.
      await sleep(PHASE_CHANGE_MS);
      expect(await saved()).toBeNull();
      expect(syncs.seen).toEqual([]);
      expect(await command(SocketEvents.START_TIMER)).toEqual({
        success: false,
        error: "Timer not found",
      });
    }, 10_000);

    it("a device offline during the change finds no timer when it reconnects", async () => {
      await configure(60, 1);
      await promoteTimerAtGameStart(
        stack.gameId,
        makeTimerBroadcaster(stack.io),
      );
      expect((await requestState(phone)).data).toMatchObject({
        isRunning: true,
      });
      phone.disconnect();
      await sleep(100);
      await changeMovement(3);
      phone.connect();
      await waitForEvent(phone, SocketEvents.CONNECT).catch(() => undefined);
      // The answer on reconnect is "no timer": the screen drops its old one
      // (TimerContext.test.tsx).
      expect(await requestState(phone)).toEqual({ success: true, data: null });
    });

    it("removes the timer even when no socket server is running, and it stays removed", async () => {
      await configure(1, 1);
      await promoteTimerAtGameStart(
        stack.gameId,
        makeTimerBroadcaster(stack.io),
      );
      expect(await saved()).toMatchObject({ isRunning: true });
      const holder = globalThis as { __bridgeBoxIO?: unknown };
      const server = holder.__bridgeBoxIO;
      holder.__bridgeBoxIO = null;
      try {
        await changeMovement(2);
      } finally {
        holder.__bridgeBoxIO = server;
      }
      expect(await saved()).toBeNull();
      await sleep(PHASE_CHANGE_MS);
      expect(await saved()).toBeNull();
      expect((await requestState(display)).data).toBeNull();
    }, 10_000);
  });
});
