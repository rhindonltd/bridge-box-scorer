import "server-only";
import { getDb } from "@/db/game";
import { hasBoardsInRound } from "@/db/game/queries/boards";
import type { MovementPlan } from "@/model/movement-plan";
import type { SectionLetter } from "@/model/participants";
import { buildSectionRows } from "@/services/setup/materialize-movement";
import { insertSectionDrafts } from "@/db/game/actions/insert-section-drafts";

/**
 * Append one round's boards to a section, in one transaction, unless that round
 * already has boards. A Swiss event is drawn a round at a time, and a retried
 * draw or start must never duplicate a round, so every Swiss materialiser goes
 * through this guard.
 *
 * `buildMovement` lays out the round; it is only called when the round is
 * absent. Returns whether anything was written.
 */
export async function appendRoundIfAbsent(
  gameId: string,
  section: SectionLetter,
  roundNumber: number,
  buildMovement: () => MovementPlan,
): Promise<{ written: boolean }> {
  const db = getDb(gameId);
  if (!db) {
    throw new Error("Game db does not exist");
  }
  if (await hasBoardsInRound(db, section, roundNumber)) {
    return { written: false };
  }
  const { boardRows, matchRows, anchors } = buildSectionRows(
    section,
    buildMovement(),
  );
  insertSectionDrafts(db, matchRows, boardRows, anchors);
  return { written: true };
}
