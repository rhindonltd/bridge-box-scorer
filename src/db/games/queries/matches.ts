import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/games";
import { matches, type Match } from "@/db/games/tables/matches";

/** Every match row in the game. */
export function findAllMatches(db: Db): Promise<Match[]> {
  return db.select().from(matches);
}

/** Every match row in one section. */
export function findSectionMatches(db: Db, section: string): Promise<Match[]> {
  return db.select().from(matches).where(eq(matches.section, section));
}

/** The teams-scored matches (head-to-head or triple) among these match ids. */
export function findTeamsMatchesByIds(
  db: Db,
  matchIds: number[],
): Promise<Match[]> {
  return db
    .select()
    .from(matches)
    .where(
      and(
        inArray(matches.id, matchIds),
        inArray(matches.kind, ["TEAMS", "TRIPLE"]),
      ),
    );
}
