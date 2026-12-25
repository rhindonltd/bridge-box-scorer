import "server-only";
import { eq, max } from "drizzle-orm";
import { type Db } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import { findSections } from "@/db/games/queries/find-sections";
import { getSectionMovement } from "@/db/games/queries/get-section-movement";
import type { SectionLetter } from "@/model/participants";
import type { SwissDrawStatus } from "@/model/swiss-draw-status";
import {
  nextSwissDrawRound,
  PAIRS_ROUND_COMPLETION,
  TEAMS_ROUND_COMPLETION,
} from "@/modules/swiss";
import { isSwissRoundComplete } from "@/services/swiss-round-completion";

/**
 * The draw status of every Swiss Pairs and Swiss Teams section that has begun
 * play, for prompting directors to draw the next round. Sections of other
 * movements, and Swiss sections before round 1 is drawn, are left out.
 */
export async function readSwissDrawStatus(db: Db): Promise<SwissDrawStatus[]> {
  const statuses: SwissDrawStatus[] = [];
  for (const { section } of await findSections(db)) {
    const selected = await getSectionMovement(db, section);
    const swiss =
      selected?.source === "SWISS"
        ? { totalRounds: selected.swiss.rounds, policy: PAIRS_ROUND_COMPLETION }
        : selected?.source === "SWISS_TEAMS"
          ? {
              totalRounds: selected.swissTeams.rounds,
              policy: TEAMS_ROUND_COMPLETION,
            }
          : null;
    if (!swiss) continue;
    const [{ round }] = await db
      .select({ round: max(boards.roundNumber) })
      .from(boards)
      .where(eq(boards.section, section));
    if (!round) continue;
    const gate = await nextSwissDrawRound(round, swiss.totalRounds, {
      isRoundComplete: (r) =>
        isSwissRoundComplete(db, section, r, swiss.policy),
    });
    statuses.push({
      section: section as SectionLetter,
      round,
      nextRound: round + 1,
      ready: gate.ok,
    });
  }
  return statuses;
}
