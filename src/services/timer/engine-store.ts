import { BridgeTimerEngine, TimerState } from "@/modules/timer";
import { findTimerState } from "@/db/games/queries/find-timer-state";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { SectionLetter } from "@/model/participants";

/**
 * In-memory engines keyed by `${gameId}:${section}` so each section of a game
 * runs an independent timer.
 *
 * Stored on `globalThis`, NOT a module-level `const`. The app runs as two
 * separate bundles (the tsx/esbuild custom server and the Next.js route
 * handlers), each with its own copy of this module. HTTP routes create/clear
 * engines (game start, movement change, timer-config save) while socket
 * handlers read them (request-state, live controls); a module-local map would
 * live once per bundle, so those two sides would never see the same engines.
 * A process-wide `globalThis` slot gives the single running process one shared
 * store across both bundles. (Same rationale as the Socket.IO server in
 * `@/socket/websocket`.)
 */
const ENGINES_KEY = "__bridgeBoxTimerEngines" as const;

type EnginesGlobal = typeof globalThis & {
  [ENGINES_KEY]?: Map<string, BridgeTimerEngine>;
};

function gameMap(): Map<string, BridgeTimerEngine> {
  const g = globalThis as EnginesGlobal;
  return (g[ENGINES_KEY] ??= new Map<string, BridgeTimerEngine>());
}

function engineKey(gameId: string, section: SectionLetter): string {
  return `${gameId}:${section}`;
}
/**
 * How many times each section's engine has been cleared, on `globalThis` for
 * the same reason as the engines. `getEngine` reads the saved state with an
 * await in between; a clear in that gap would otherwise let it cache the
 * timer it had just read, bringing a cleared timer back in memory.
 */
const CLEARS_KEY = "__bridgeBoxTimerClears" as const;
type ClearsGlobal = typeof globalThis & {
  [CLEARS_KEY]?: Map<string, number>;
};
function clearCounts(): Map<string, number> {
  const g = globalThis as ClearsGlobal;
  return (g[CLEARS_KEY] ??= new Map<string, number>());
}

export async function createEngine(
  gameId: string,
  section: SectionLetter,
  boardsPerRound: number,
  totalRounds: number,
  playDuration: number,
  moveDuration: number,
  options?: {
    breaks?: TimerState["breaks"];
    warningSeconds?: number;
    requiresDrawBetweenRounds?: boolean;
  },
) {
  const newTimerState: TimerState = {
    version: 1,
    phase: "play",
    board: 1,
    round: 1,
    boardsPerRound,
    totalRounds,
    playDuration,
    moveDuration,
    breaks: options?.breaks ?? [],
    warningSeconds: options?.warningSeconds,
    requiresDrawBetweenRounds: options?.requiresDrawBetweenRounds,
    // A Swiss event's round 1 is drawn at the start, so it begins in play.
    drawnRound: options?.requiresDrawBetweenRounds ? 1 : undefined,
    isRunning: false,
    phaseStartedAt: null,
    remainingMs: playDuration * 1000,
    breakDurationMs: null,
  };

  const engine = new BridgeTimerEngine(newTimerState);
  // Live before the state is saved, so a clear that lands while it is being
  // saved removes this engine too (callers check `isCurrentEngine`).
  const key = engineKey(gameId, section);
  gameMap().set(key, engine);
  try {
    await updateTimerState(gameId, section, newTimerState);
  } catch (err) {
    if (gameMap().get(key) === engine) gameMap().delete(key);
    throw err;
  }
  return engine;
}

export async function getEngine(gameId: string, section: SectionLetter) {
  const key = engineKey(gameId, section);
  const engines = gameMap();
  let engine = engines.get(key);
  if (engine) return engine;
  const clearsBefore = clearCounts().get(key) ?? 0;
  const timerState = await findTimerState(gameId, section);
  // Cleared while the state was read: what was read is gone.
  if ((clearCounts().get(key) ?? 0) !== clearsBefore) return null;
  // Another caller loaded (or created) it meanwhile: share that one.
  const loaded = engines.get(key);
  if (loaded) return loaded;
  if (timerState) {
    engine = new BridgeTimerEngine(timerState);
    engines.set(key, engine);
    return engine;
  }
  return null;
}

/**
 * Drop any in-memory engine for a section so a later `getEngine` re-reads from
 * persisted state (or returns null when it has been cleared). Used when a
 * section's timer is cleared — e.g. its movement changed — so the stale engine
 * doesn't keep serving the old config. Returns true when an engine was removed.
 */
export function clearEngine(gameId: string, section: SectionLetter): boolean {
  const key = engineKey(gameId, section);
  clearCounts().set(key, (clearCounts().get(key) ?? 0) + 1);
  return gameMap().delete(key);
}
/**
 * Whether `engine` is still the section's live engine. It stops being so when
 * the section's timer is cleared or replaced (a movement change, a split, a
 * config save). Work that was started on an engine and awaited something (a
 * scheduled phase change, a director command) checks this before it persists
 * or broadcasts again, so a timer that has been cleared cannot come back.
 */
export function isCurrentEngine(
  gameId: string,
  section: SectionLetter,
  engine: BridgeTimerEngine,
): boolean {
  return gameMap().get(engineKey(gameId, section)) === engine;
}

/**
 * A change to `engine` could not be saved. The saved state is the authority,
 * so the changed engine is dropped and the section's timer is read back from
 * the database, as a restart would. Returns the engine now serving the saved
 * state, or null when there is none or `engine` had already been cleared or
 * replaced (then nothing of it is live to undo).
 *
 * Unlike {@link clearEngine} this does not count as a clear: a read already
 * in flight loads the same saved state, so it may keep its result.
 */
export async function reloadSavedEngine(
  gameId: string,
  section: SectionLetter,
  engine: BridgeTimerEngine,
): Promise<BridgeTimerEngine | null> {
  if (!isCurrentEngine(gameId, section, engine)) return null;
  gameMap().delete(engineKey(gameId, section));
  return getEngine(gameId, section);
}
export function getAllEngines() {
  return gameMap();
}
