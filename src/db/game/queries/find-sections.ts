import { Db } from "@/db/game";
import { sections, Section } from "@/db/game/tables/sections";
import { asc } from "drizzle-orm";

/**
 * List all sections for a game, ordered by display ordinal.
 */
export async function findSections(db: Db): Promise<Section[]> {
  return await db.select().from(sections).orderBy(asc(sections.ordinal));
}
