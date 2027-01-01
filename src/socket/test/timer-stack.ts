/**
 * A started game with a live section timer, on the real stack (see
 * `real-stack.ts`): the production Socket.IO server, real SQLite, the real
 * director check, engine store and phase scheduler.
 *
 * Used by the timer handlers' integration tests. The director's timer is
 * configured on the setup screen before the start, so the start promotes it:
 * it is running in round 1's play when the test begins. `config` changes the
 * configuration (breaks, for instance) and `movement` the section's movement
 * (a Swiss event). With `{ timer: false }` the section has no timer at all.
 */
import { sql } from "drizzle-orm";
import { apiRequest, routeParams } from "@/db/test/route-fixture";
import { requireGameDb } from "@/db/games";
import { findTimerState } from "@/db/games/queries/find-timer-state";
import type { BreakConfig, TimerState } from "@/modules/timer";
import type { SelectedMovement } from "@/model/selected-movement";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import { SocketEvents } from "@/socket/socket-events";
import { startRealStack, type RealStack } from "./real-stack";
import { emitWithAck, sleep, waitForEvent } from "./socket-helpers";

type Device = Awaited<ReturnType<RealStack["connect"]>>;

/** What a timer screen is sent: the state, its section and the server clock. */
type TimerSnapshot = TimerState & { section: string; serverNow: number };

/** The timer configuration the director saves before the start. */
export const TIMER_CONFIG = {
  boardsPerRound: 2,
  totalRounds: 3,
  playDuration: 420,
  moveDuration: 60,
};

/**
 * Make SQLite refuse every write to a game's timer rows, as a full or failing
 * disk would. Everything else in the game's database still saves.
 */
export function failTimerSaves(gameId: string) {
  const db = requireGameDb(gameId);
  for (const op of ["INSERT", "UPDATE"]) {
    db.run(
      sql.raw(
        `CREATE TRIGGER fail_timer_${op} BEFORE ${op} ON metadata WHEN NEW.key LIKE 'timer:%' BEGIN SELECT RAISE(ABORT, 'disk I/O error'); END`,
      ),
    );
  }
}

/** Let the game's timer rows be saved again. */
export function allowTimerSaves(gameId: string) {
  const db = requireGameDb(gameId);
  for (const op of ["INSERT", "UPDATE"]) {
    db.run(sql.raw(`DROP TRIGGER fail_timer_${op}`));
  }
}

/** Long enough for a broadcast that is coming to arrive. */
const SETTLE_MS = 100;

export interface TimerStack {
  stack: RealStack;
  gameId: string;
  /** Connected, in the game's room and section A's timer room. */
  director: Device;
  /** A new device in the game's room and `section`'s timer room. */
  watcher(section?: string): Promise<Device>;
  /** A director timer command for section A, acknowledged. */
  command(
    event: string,
    extra?: Record<string, unknown>,
  ): Promise<{ success: boolean; error?: string }>;
  /** What a timer screen asks for on mount and on reconnect. */
  requestState(
    device: Device,
    section?: string,
  ): Promise<{ success: boolean; data: TimerSnapshot | null }>;
  /** The next `timer:sync` `device` receives, or "none" within `ms`. */
  nextSync(device: Device, ms?: number): Promise<TimerSnapshot | "none">;
  /** Section A's timer as saved in the game's database. */
  saved(): Promise<TimerState | null>;
  stop(): Promise<void>;
}

export async function startTimerStack({
  timer = true,
  config = {},
  movement,
}: {
  timer?: boolean;
  config?: Partial<typeof TIMER_CONFIG> & { breaks?: BreakConfig[] };
  movement?: SelectedMovement;
} = {}): Promise<TimerStack> {
  const stack = await startRealStack({
    movement,
    beforeStart: timer
      ? async ({ gameId, directorToken }) => {
          const { PUT } =
            await import("@/app/api/games/[gameId]/sections/[section]/timer/config/route");
          const res = await PUT(
            apiRequest(`/api/games/${gameId}/sections/A/timer/config`, {
              method: "PUT",
              headers: { "x-director-token": directorToken },
              body: { ...TIMER_CONFIG, ...config },
            }),
            routeParams({ gameId, section: "A" }),
          );
          /* v8 ignore next -- only fires when the test setup itself is broken */
          if (res.status !== 200) throw new Error(`timer config ${res.status}`);
        }
      : undefined,
  });
  const { gameId } = stack;

  function requestState(device: Device, section = "A") {
    return emitWithAck<{ success: boolean; data: TimerSnapshot | null }>(
      device,
      SocketEvents.REQUEST_STATE_TIMER,
      { gameId, section },
    );
  }

  async function watcher(section = "A") {
    const device = await stack.connect();
    await emitWithAck(device, SocketEvents.JOIN_GAME, { gameId });
    await requestState(device, section);
    return device;
  }

  const director = await watcher();

  return {
    stack,
    gameId,
    director,
    watcher,
    requestState,
    async command(event, extra = {}) {
      return emitWithAck(director, event, {
        gameType: "PAIRS",
        gameId,
        section: "A",
        directorToken: stack.directorToken,
        ...extra,
      });
    },
    nextSync(device, ms = 2_000) {
      return (
        waitForEvent(
          device,
          SocketEvents.TIMER_SYNC,
          ms,
        ) as Promise<TimerSnapshot>
      ).catch(() => "none" as const);
    },
    saved: () => findTimerState(gameId, "A"),
    async stop() {
      // Let any last broadcast land before the server closes.
      await sleep(SETTLE_MS);
      cancelGameSchedule(gameId, "A");
      await stack.stop();
    },
  };
}
