import type { BridgeTimerEngine } from "@/modules/timer";
import type { SectionLetter } from "@/model/participants";
import { getDb } from "@/db/games";
import { highestRoundInSection } from "@/db/games/queries/boards";
import { isCurrentEngine } from "@/services/timer/engine-store";
import { logger } from "@/lib/log";

/**
 * Bring a Swiss timer up to date with the draws actually made.
 *
 * A draw is committed with its round's boards, in one transaction, so the
 * section's highest board round is the authority for the rounds drawn. The
 * timer keeps its own copy (`drawnRound`), saved separately; if that save
 * failed, the timer is behind. This hands the true figure to
 * `engine.acceptDraw`, whose rules pick the phase: a timer waiting for that
 * round starts its move, one in a break or an earlier phase only records it
 * (the countdown carries on), and one already up to date is unchanged. So it
 * is safe to run at any time and as often as wanted.
 *
 * The caller saves the engine when this reports a change. A no-op for a timer
 * that is not Swiss or is no longer the section's live one. Best-effort: if
 * the boards cannot be read, the timer goes on with what it knows.
 */
export async function reconcileDrawnRound(
  gameId: string,
  section: SectionLetter,
  engine: BridgeTimerEngine,
): Promise<"started" | "recorded" | "unchanged"> {
  if (!engine.getState().requiresDrawBetweenRounds) return "unchanged";
  let drawn: number;
  try {
    const db = getDb(gameId);
    if (!db) return "unchanged";
    drawn = await highestRoundInSection(db, section);
  } catch (err) {
    logger.error(
      { err, gameId, section },
      "Failed to read the rounds drawn for the timer",
    );
    return "unchanged";
  }
  // Cleared or replaced while the boards were read: leave it alone.
  if (!isCurrentEngine(gameId, section, engine)) return "unchanged";
  return engine.acceptDraw(drawn);
}
