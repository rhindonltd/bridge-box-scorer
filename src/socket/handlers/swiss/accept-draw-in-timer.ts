import { Server } from "socket.io";
import { getEngine, isCurrentEngine } from "@/services/timer/engine-store";
import { scheduleGame, cancelGameSchedule } from "@/services/timer/scheduler";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { makeTimerBroadcaster } from "@/socket/handlers/timer/broadcast-timer";
import { SectionLetter } from "@/model/participants";
import { logger } from "@/lib/log";
import { saveTimer } from "@/services/timer/save-timer";
/**
 * Tell a Swiss section's timer that the director accepted the draw for round
 * `round` (`engine.acceptDraw`). The acceptance is recorded in the timer's
 * saved state, so it survives a restart, and never interrupts a countdown:
 *
 * - a timer waiting for this round starts its move countdown now, and the
 *   pending phase change (none while waiting) is replaced by the move's;
 * - a timer in the break before it, or still in an earlier phase, carries on:
 *   its pending phase change stays armed and, when it fires, goes straight to
 *   the round's move countdown;
 * - a repeated acceptance changes nothing.
 *
 * A no-op when the section has no timer. Any failure is logged and swallowed:
 * the draw itself has already been committed, so a timer problem must not
 * fail it.
 */
export async function acceptDrawInTimer(
  io: Server,
  gameId: string,
  section: SectionLetter,
  round: number,
): Promise<void> {
  try {
    const engine = await getEngine(gameId, section);
    if (!engine || !isCurrentEngine(gameId, section, engine)) return;
    const outcome = engine.acceptDraw(round);
    // A repeated acceptance: nothing changed, so nothing to save or announce.
    if (outcome === "unchanged") return;
    const restarted = outcome === "started";
    if (restarted) cancelGameSchedule(gameId, section);
    const broadcast = makeTimerBroadcaster(io);
    await saveTimer(gameId, section, engine, broadcast);
    // Cleared while it was being saved (a movement change): announce and arm
    // nothing.
    if (!isCurrentEngine(gameId, section, engine)) return;
    broadcast(gameId, section, engine.getState());
    if (restarted) {
      scheduleGame(gameId, section, engine, { updateTimerState, broadcast });
    }
  } catch (err) {
    logger.error(
      { err, gameId, section, round },
      "Failed to record an accepted draw in the timer",
    );
  }
}
