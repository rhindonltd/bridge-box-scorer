import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import type { MovementPlan } from "@/model/movement-plan";
import type { SectionLetter } from "@/model/participants";
import {
  buildSectionRows,
  insertSectionDrafts,
} from "@/services/materialize-movement";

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
  const db = await getDb(gameId);
  if (!db) {
    throw new Error("Game db does not exist");
  }
  const existing = await db
    .select({ n: boards.boardNumber })
    .from(boards)
    .where(
      and(eq(boards.section, section), eq(boards.roundNumber, roundNumber)),
    )
    .limit(1);
  if (existing.length > 0) {
    return { written: false };
  }
  const { boardRows, matchRows, anchors } = buildSectionRows(
    section,
    buildMovement(),
  );
  insertSectionDrafts(db, matchRows, boardRows, anchors);
  return { written: true };
}
