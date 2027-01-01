/**
 * A timer change that cannot be saved, on the real stack: the production
 * socket server, the real engine store and phase scheduler, and real SQLite.
 * The failure is real too: triggers make SQLite refuse every write to the
 * game's `timer:` rows, as a full or failing disk would.
 *
 * The saved state is the authority. For a director command, an automatic
 * phase change, restart recovery, finalising and a Swiss draw, a failed save
 * must leave:
 * - the database as it was;
 * - devices told only the saved state, and a device that asks afterwards
 *   given the saved state too (not the change held in memory);
 * - a phase change armed only for the saved state;
 * - the next successful operation working from the saved state, not from the
 *   change that failed.
 */
import { afterEach, describe, expect, it } from "vitest";
import { updateTimerState } from "@/db/game/actions/update-timer-state";
import { clearEngine } from "@/services/timer/engine-store";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import { clearSectionTimer } from "@/services/timer/clear-section-timer";
import { resumeTimersAtStartup } from "@/services/timer/resume-timers";
import { pauseGameTimers } from "@/services/timer/pause-game-timers";
import { applyTimerRoundCount } from "@/services/timer/apply-round-count";
import { makeTimerBroadcaster } from "@/socket/broadcast/timer-sync";
import { acceptDrawInTimer } from "@/services/timer/accept-draw-in-timer";
import { SocketEvents } from "@/socket/socket-events";
import { recordEvents, sleep } from "@/socket/test/socket-helpers";
import {
  allowTimerSaves,
  failTimerSaves,
  startTimerStack,
  TIMER_CONFIG,
  type TimerStack,
} from "@/socket/test/timer-stack";
import type { TimerState } from "@/modules/timer";

/** Longer than a 1 s countdown plus the scheduler's 1 s buffer. */
const PHASE_CHANGE_MS = 3_000;
/** Long enough for a broadcast that is coming to arrive. */
const SETTLE_MS = 150;

/** Whether a phase change is pending for the section. */
function isArmed(gameId: string): boolean {
  const scheduled = (globalThis as Record<string, unknown>)
    .__bridgeBoxScheduledGames as Map<string, unknown> | undefined;
  return scheduled?.has(`${gameId}:A`) ?? false;
}

describe("a timer change that cannot be saved (real stack)", () => {
  let t: TimerStack;
  let heard: ReturnType<typeof recordEvents>;
  afterEach(async () => {
    // Remove this game's timer, so a later restart test finds only its own.
    await clearSectionTimer(t.gameId, "A");
    await t.stop();
  });

  /** A display watching section A, and what it is sent from now on. */
  async function watch() {
    const display = await t.watcher();
    return recordEvents(display, [SocketEvents.TIMER_SYNC]);
  }

  /** What a timer screen opened now is given. */
  async function snapshot() {
    const device = await t.stack.connect();
    return (await t.requestState(device)).data;
  }

  /** Every sync heard is the saved state; a fresh screen is given it too. */
  async function expectDevicesShow(saved: TimerState) {
    await sleep(SETTLE_MS);
    for (const { payload } of heard.seen) expect(payload).toMatchObject(saved);
    expect(await snapshot()).toMatchObject(saved);
  }
  describe("a director command", () => {
    it("leaves the saved timer running, tells devices so, and keeps its phase change armed", async () => {
      t = await startTimerStack();
      heard = await watch();
      const before = (await t.saved())!;
      failTimerSaves(t.gameId);

      const ack = await t.command(SocketEvents.PAUSE_TIMER);

      expect(ack).toEqual({ success: false, error: "Internal error" });
      expect(await t.saved()).toEqual(before);
      await expectDevicesShow(before);
      expect(heard.seen).toHaveLength(1);
      expect(isArmed(t.gameId)).toBe(true);

      // Once saves work again, the same pause succeeds from the saved clock.
      allowTimerSaves(t.gameId);
      expect(await t.command(SocketEvents.PAUSE_TIMER)).toEqual({
        success: true,
      });
      const paused = (await t.saved())!;
      expect(paused).toMatchObject({
        phase: "play",
        round: 1,
        isRunning: false,
      });
      expect(paused.remainingMs).toBeGreaterThan(0);
      expect(paused.remainingMs).toBeLessThanOrEqual(
        TIMER_CONFIG.playDuration * 1000,
      );
      expect(isArmed(t.gameId)).toBe(false);
    });

    it("is not brought back by the next command that succeeds", async () => {
      t = await startTimerStack();
      heard = await watch();
      const before = (await t.saved())!;
      failTimerSaves(t.gameId);

      // The move into round 2 is refused...
      await t.command(SocketEvents.NEXT_ROUND_TIMER);
      expect(await t.saved()).toEqual(before);
      await expectDevicesShow(before);

      // ...so a pause that works afterwards pauses round 1's play.
      allowTimerSaves(t.gameId);
      await t.command(SocketEvents.PAUSE_TIMER);
      expect(await t.saved()).toMatchObject({
        phase: "play",
        round: 1,
        isRunning: false,
      });
    });

    it("adds the time once: a failed adjust is not counted by the next", async () => {
      t = await startTimerStack();
      await t.command(SocketEvents.PAUSE_TIMER);
      heard = await watch();
      const before = (await t.saved())!;
      failTimerSaves(t.gameId);

      await t.command(SocketEvents.ADJUST_TIME_TIMER, { deltaSeconds: 30 });
      expect(await t.saved()).toEqual(before);
      await expectDevicesShow(before);

      allowTimerSaves(t.gameId);
      await t.command(SocketEvents.ADJUST_TIME_TIMER, { deltaSeconds: 30 });
      expect((await t.saved())!.remainingMs).toBe(before.remainingMs! + 30_000);
    });
  });

  describe("an automatic phase change", () => {
    it("stays in the saved phase at 0:00, is not re-armed, and the director moves it on", async () => {
      t = await startTimerStack();
      // Cut round 1's play to its last second.
      await t.command(SocketEvents.ADJUST_TIME_TIMER, {
        deltaSeconds: -(TIMER_CONFIG.playDuration - 1),
      });
      heard = await watch();
      const before = (await t.saved())!;
      failTimerSaves(t.gameId);

      await sleep(PHASE_CHANGE_MS);

      // The move into round 2 was not saved, so nobody sees it.
      expect(await t.saved()).toEqual(before);
      await expectDevicesShow(before);
      // Not retried against a failing database.
      expect(isArmed(t.gameId)).toBe(false);

      allowTimerSaves(t.gameId);
      await t.command(SocketEvents.NEXT_ROUND_TIMER);
      expect(await t.saved()).toMatchObject({ phase: "move", round: 2 });
    });
  });

  describe("restart recovery", () => {
    it("leaves a timer that ran out while the box was off as saved, and pauses it on a later restart", async () => {
      t = await startTimerStack();
      // Saved as running, with round 1's play long over; then the box restarts
      // (nothing in memory, nothing armed).
      const ranOut: TimerState = {
        ...(await t.saved())!,
        isRunning: true,
        phaseStartedAt: Date.now() - 60 * 60_000,
        remainingMs: null,
      };
      await updateTimerState(t.gameId, "A", ranOut);
      heard = await watch();
      cancelGameSchedule(t.gameId, "A");
      clearEngine(t.gameId, "A");
      failTimerSaves(t.gameId);

      await resumeTimersAtStartup(makeTimerBroadcaster(t.stack.io));
      await sleep(PHASE_CHANGE_MS);

      // Neither the pause nor the phase change it re-armed was saved.
      expect(await t.saved()).toEqual(ranOut);
      await expectDevicesShow(ranOut);
      expect(heard.seen.some(({ payload }) => payload.pausedByRestart)).toBe(
        false,
      );
      expect(isArmed(t.gameId)).toBe(false);

      // The next restart, with saves working, pauses it for the director.
      allowTimerSaves(t.gameId);
      clearEngine(t.gameId, "A");
      await resumeTimersAtStartup(makeTimerBroadcaster(t.stack.io));
      expect(await t.saved()).toMatchObject({
        phase: "play",
        round: 1,
        isRunning: false,
        pausedByRestart: true,
      });
    });
  });

  describe("finalising", () => {
    it("leaves the timer running as saved when it cannot be paused", async () => {
      t = await startTimerStack();
      heard = await watch();
      const before = (await t.saved())!;
      failTimerSaves(t.gameId);

      await pauseGameTimers(t.gameId, makeTimerBroadcaster(t.stack.io));

      expect(await t.saved()).toEqual(before);
      await expectDevicesShow(before);
      expect(isArmed(t.gameId)).toBe(true);
    });
  });

  describe("a Swiss draw accepted", () => {
    it("keeps the timer waiting for the draw, and a later acceptance starts the move", async () => {
      t = await startTimerStack({
        movement: {
          source: "SWISS",
          swiss: { tables: 3, rounds: 3, boardsPerRound: 2 },
        },
      });
      // Round 1's play ends with round 2 not yet drawn: the timer waits.
      await t.command(SocketEvents.ADJUST_TIME_TIMER, {
        deltaSeconds: -(TIMER_CONFIG.playDuration - 1),
      });
      await sleep(PHASE_CHANGE_MS);
      const waiting = (await t.saved())!;
      expect(waiting).toMatchObject({ phase: "awaitingDraw", drawnRound: 1 });
      heard = await watch();
      failTimerSaves(t.gameId);

      // The draw is committed elsewhere; the timer's record of it fails.
      await acceptDrawInTimer(
        t.gameId,
        "A",
        2,
        makeTimerBroadcaster(t.stack.io),
      );

      expect(await t.saved()).toEqual(waiting);
      await expectDevicesShow(waiting);

      allowTimerSaves(t.gameId);
      await acceptDrawInTimer(
        t.gameId,
        "A",
        2,
        makeTimerBroadcaster(t.stack.io),
      );
      expect(await t.saved()).toMatchObject({
        phase: "move",
        round: 2,
        drawnRound: 2,
      });
    });

    it("keeps the saved round count when a change made with no socket server cannot be saved", async () => {
      t = await startTimerStack({
        movement: {
          source: "SWISS",
          swiss: { tables: 3, rounds: 3, boardsPerRound: 2 },
        },
      });
      const before = (await t.saved())!;
      failTimerSaves(t.gameId);

      await expect(
        applyTimerRoundCount(t.gameId, "A", 5, null),
      ).rejects.toThrow();

      expect(await t.saved()).toEqual(before);
      expect(await snapshot()).toMatchObject({
        totalRounds: before.totalRounds,
      });
    });
  });
});
