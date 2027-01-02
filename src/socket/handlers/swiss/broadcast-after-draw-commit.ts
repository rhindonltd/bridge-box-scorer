import { Server } from "socket.io";
import { notifyGameChanged } from "@/socket/broadcast/game-changed";
import { makeTimerBroadcaster } from "@/socket/broadcast/timer-sync";
import { acceptDrawInTimer } from "@/services/timer/accept-draw-in-timer";
import type { SectionLetter } from "@/model/participants";

/**
 * The live-update fan-out every Swiss / Swiss Teams draw commit performs, in
 * order:
 *
 *  1. `game:changed` (topics `game` and `results`) to the whole game room:
 *     every seated device reads its schedule again and moves into the newly
 *     drawn round (a teams away pair learns where it is moving), the results
 *     screens read the new standings, and a "draw the next round" prompt still
 *     open on another director device reads the draw status and closes.
 *  2. Tell the section's timer that round `round` is drawn
 *     (`acceptDrawInTimer`): a timer waiting for it starts the move countdown;
 *     one still in a break or an earlier phase records it and carries on.
 *
 * Both the pairs and the teams draw handlers call this identically after a
 * successful commit, so it is the single owner of the sequence. The caller
 * still sends its own (format-specific) success ack.
 */
export async function broadcastAfterDrawCommit(
  io: Server,
  gameId: string,
  section: SectionLetter,
  round: number,
): Promise<void> {
  notifyGameChanged(gameId, ["game", "results"], io);
  await acceptDrawInTimer(gameId, section, round, makeTimerBroadcaster(io));
}

/**
 * The rejection reasons shared by both Swiss draw handlers. Each format extends
 * this with its own structural-invalidity message (`INVALID_SEATING` for pairs,
 * `INVALID_MATCHES` / `ODD_TEAM_COUNT` for teams) and its own "not this
 * movement" message.
 */
export const COMMON_DRAW_REJECTION_MESSAGE: Record<string, string> = {
  ROUND_INCOMPLETE:
    "All results for the current round must be in before drawing the next round.",
  EVENT_COMPLETE: "All rounds have already been drawn.",
};

/** The fallback message when a rejection reason has no specific text. */
export const DEFAULT_DRAW_REJECTION = "Could not draw the next round.";
