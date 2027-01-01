import { BridgeTimerEngine, TimerState } from "@/modules/timer";
import { SectionLetter } from "@/model/participants";
import { logger } from "@/lib/log";
import { reconcileDrawnRound } from "@/services/timer/reconcile-drawn-round";
import {
  isCurrentEngine,
  reloadSavedEngine,
} from "@/services/timer/engine-store";

type SchedulerDeps = {
  updateTimerState: (
    gameId: string,
    section: SectionLetter,
    timerState: TimerState,
  ) => Promise<void>;

  broadcast: (
    gameId: string,
    section: SectionLetter,
    timerState: TimerState,
  ) => void;
};

type ScheduledGame = {
  timeout: NodeJS.Timeout;
};

/**
 * Scheduled phase transitions keyed by `${gameId}:${section}` so each section's
 * timer advances independently.
 *
 * Stored on `globalThis`, NOT a module-level `const`: game start
 * (`promoteTimerAtGameStart`) schedules from the Next.js route bundle while the
 * live controls (start/pause/next/…) run in the custom-server bundle, and both
 * must operate on the same set of timeouts. A module-local map would live once
 * per bundle. (Same rationale as the engine store in `@/services/timer/engine-store` and
 * the Socket.IO server in `@/socket/websocket`.)
 */
const SCHEDULED_KEY = "__bridgeBoxScheduledGames" as const;

type ScheduledGlobal = typeof globalThis & {
  [SCHEDULED_KEY]?: Map<string, ScheduledGame>;
};

function scheduledGames(): Map<string, ScheduledGame> {
  const g = globalThis as ScheduledGlobal;
  return (g[SCHEDULED_KEY] ??= new Map<string, ScheduledGame>());
}

function scheduleKey(gameId: string, section: SectionLetter): string {
  return `${gameId}:${section}`;
}

export function cancelGameSchedule(gameId: string, section: SectionLetter) {
  const key = scheduleKey(gameId, section);
  const games = scheduledGames();
  const existing = games.get(key);

  if (!existing) {
    return;
  }

  clearTimeout(existing.timeout);

  games.delete(key);
}

export function scheduleGame(
  gameId: string,
  section: SectionLetter,
  engine: BridgeTimerEngine,
  deps: SchedulerDeps,
) {
  cancelGameSchedule(gameId, section);

  const state = engine.getState();

  if (!state.isRunning) {
    return;
  }

  if (state.phase === "finished") {
    return;
  }

  // `awaitingDraw` is open-ended: a Swiss round waits for the director to draw
  // the next round, with no timed auto-advance. Do not arm a timeout — the draw
  // commit resumes the timer into the next round's play.
  if (state.phase === "awaitingDraw") {
    return;
  }

  // Intentional 1-second buffer: ensures the phase transition fires slightly
  // after the displayed timer hits 00:00, giving clients time to render the
  // final tick before the state changes.
  const delay = Math.max(0, engine.getRemainingMs() + 1000);

  const timeout = setTimeout(async () => {
    // This runs `delay` ms later, detached from any caller: nothing awaits the
    // promise this async callback returns. A throw here (e.g. updateTimerState
    // rejecting on a transient DB error) would otherwise be an unhandled
    // rejection — historically a process-crash risk. Catch it, log with
    // context, and clear this section's schedule rather than rescheduling into
    // a broken state; other sections keep running. The saved state is the
    // authority: the engine moved on in memory but that was not saved, so the
    // section is read back from the database and devices are told what is
    // saved. It is not re-armed (a failing database would retry every
    // second): the clock shows 0:00 and the director moves it on.
    try {
      // A Swiss phase change depends on the rounds drawn: a draw accepted
      // during this phase whose record in the timer was not saved still
      // counts (the section's boards are the authority).
      await reconcileDrawnRound(gameId, section, engine);
      // The section's timer was cleared or replaced since this was armed:
      // the engine is detached, so it must not write or announce anything.
      if (!isCurrentEngine(gameId, section, engine)) {
        cancelGameSchedule(gameId, section);
        return;
      }
      engine.nextPhase();
      await deps.updateTimerState(gameId, section, engine.getState());
      // Cleared while the state was being saved: the clear deleted what was
      // written, so stop here rather than announce or re-arm it.
      if (!isCurrentEngine(gameId, section, engine)) return;
      deps.broadcast(gameId, section, engine.getState());

      /**
       * If the engine auto-continued
       * into the next phase,
       * schedule the next transition.
       */
      scheduleGame(gameId, section, engine, deps);
    } catch (err) {
      logger.error(
        { err, gameId, section },
        "Timer transition failed; clearing its schedule",
      );
      cancelGameSchedule(gameId, section);
      try {
        const saved = await reloadSavedEngine(gameId, section, engine);
        if (saved) deps.broadcast(gameId, section, saved.getState());
      } catch (restoreErr) {
        logger.error(
          { err: restoreErr, gameId, section },
          "Failed to restore the saved timer after a failed transition",
        );
      }
    }
  }, delay);

  scheduledGames().set(scheduleKey(gameId, section), {
    timeout,
  });
}
