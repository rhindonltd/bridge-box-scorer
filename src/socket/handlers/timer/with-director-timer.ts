import { Server } from "socket.io";
import { BridgeTimerEngine } from "@/modules/timer";
import { getEngine, isCurrentEngine } from "@/services/timer/engine-store";
import { updateTimerState } from "@/db/game/actions/update-timer-state";
import { scheduleGame, cancelGameSchedule } from "@/services/timer/scheduler";
import { validateDirectorToken } from "@/services/security/validate-director-token";
import { HandlerError } from "@/socket/handlers/handler-wrapper";
import { assertNotFinalised } from "@/socket/middleware/finalised-guard";
import { makeTimerBroadcaster } from "../../broadcast/timer-sync";
import { saveTimer } from "@/services/timer/save-timer";
import { SectionLetter } from "@/model/participants";

/** The director-mutation preamble every timer command shares. */
interface DirectorTimerPayload {
  gameId: string;
  section: SectionLetter;
  directorToken: string;
}

/**
 * Shared wiring for the director-authed timer command handlers (start, pause,
 * next round, previous, adjust time). Every one of them:
 *
 *  1. validates the director token (→ Unauthorized),
 *  2. resolves the section's engine (→ Timer not found),
 *  3. runs a command-specific mutation on the engine,
 *  4. persists the new state and broadcasts it (a failed save puts the
 *     timer back to its saved state instead: see `saveTimer`), then
 *  5. re-arms the phase scheduler — except pause, which cancels it instead.
 *
 * This factory owns 1, 2, 4 and 5 so each handler supplies only step 3 via
 * `apply`. Pass `reschedule: false` for pause (the schedule is cancelled rather
 * than re-armed). Throws {@link HandlerError} for the auth / missing-engine
 * cases, which `registerHandler` acks as user-facing failures.
 */
export function makeDirectorTimerRunner(io: Server) {
  const broadcast = makeTimerBroadcaster(io);

  return async function runDirectorTimerCommand(
    payload: DirectorTimerPayload,
    apply: (engine: BridgeTimerEngine) => void | Promise<void>,
    options: { reschedule?: boolean } = {},
  ): Promise<void> {
    const { gameId, section, directorToken } = payload;

    if (!validateDirectorToken(directorToken, gameId)) {
      throw new HandlerError("Unauthorized");
    }

    await assertNotFinalised(gameId);
    const engine = await getEngine(gameId, section);
    // Also refused when the timer was cleared while it was being loaded.
    if (!engine || !isCurrentEngine(gameId, section, engine)) {
      throw new HandlerError("Timer not found");
    }
    await apply(engine);
    // Cleared while the change read something (a Swiss start reads the
    // rounds drawn): nothing of it is live, so nothing is saved.
    if (!isCurrentEngine(gameId, section, engine)) {
      throw new HandlerError("Timer not found");
    }
    if (options.reschedule === false) {
      // Paused: drop any pending phase transition rather than re-arming one.
      cancelGameSchedule(gameId, section);
    }
    await saveTimer(gameId, section, engine, broadcast);
    // Cleared while the state was being saved (the clear deleted what was
    // written): the command was accepted, but there is nothing to announce or
    // re-arm.
    if (!isCurrentEngine(gameId, section, engine)) return;
    broadcast(gameId, section, engine.getState());
    if (options.reschedule !== false) {
      scheduleGame(gameId, section, engine, { updateTimerState, broadcast });
    }
  };
}
