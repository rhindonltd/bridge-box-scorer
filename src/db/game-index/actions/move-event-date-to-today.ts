import "server-only";
import { getDb } from "@/db/game-index";
import { games } from "@/db/game-index/schema";
import { and, eq, ne, sql } from "drizzle-orm";

/**
 * Set a game's event date to `today` ("YYYY-MM-DD") when it is dated another
 * day, for use as the game starts. A game set up on an earlier day (setup left
 * overnight, or running past midnight) would otherwise export that earlier
 * date to USEBIO, PBN, BridgeWebs and the EBU.
 *
 * Moving the date also clears the BridgeWebs event: it was picked from the
 * earlier day's calendar, and publishing to the wrong day's entry is worse
 * than uploading without one. A game already dated today is left untouched.
 *
 * Returns whether the date was changed.
 */
export async function moveEventDateToToday(
  gameId: string,
  today: string,
): Promise<{ changed: boolean }> {
  const db = getDb();
  const result = await db
    .update(games)
    .set({
      eventDate: today,
      bridgewebsEventId: null,
      updatedAt: new Date().toISOString(),
    })
    .where(
      and(
        eq(games.gameId, gameId),
        // Compare the day only: older rows hold a full ISO timestamp.
        ne(sql`substr(${games.eventDate}, 1, 10)`, today),
      ),
    );
  const changes = (result as { changes?: number }).changes ?? 0;
  return { changed: changes > 0 };
}
