import "server-only";
import { getDb } from "@/db/game-index";
import { isGameStarted } from "@/db/games/queries/is-game-started";
import { BridgeGame, games } from "@/db/game-index/schema";
import { desc, isNull } from "drizzle-orm";
import { eventDay, localDateOnly } from "@/model/event-date";

/** Open (not finalised) games, most recently created first. */
async function findOpenGames(): Promise<BridgeGame[]> {
  const db = getDb();
  return db
    .select()
    .from(games)
    .where(isNull(games.finalisedAt))
    .orderBy(desc(games.createdAt));
}

/** The given games split by whether they have started (boards materialised). */
async function filterByStarted(
  candidates: BridgeGame[],
  wantStarted: boolean,
): Promise<BridgeGame[]> {
  const started = await Promise.all(
    candidates.map((g) => isGameStarted(g.gameId)),
  );
  return candidates.filter((_, i) => started[i] === wantStarted);
}

/**
 * Started, not finalised games, most recently created first. Feeds the
 * "Manage Game" list: games still being set up are listed under "Create Game"
 * instead, and finalised games under "Export Game". Not filtered by date: a
 * game that runs past midnight must stay manageable.
 */
export async function findAllGames(): Promise<BridgeGame[]> {
  return filterByStarted(await findOpenGames(), true);
}

/**
 * Games that have been created but not started yet, dated today or later, most
 * recently created first. Feeds the "Create Game" screen, so a director can
 * carry on setting one up. A game can only be played on its event day, so
 * drafts from earlier days are hidden (not deleted), matching the Join list.
 */
export async function findNotStartedGames(): Promise<BridgeGame[]> {
  const today = localDateOnly(new Date());
  const current = (await findOpenGames()).filter(
    (g) => eventDay(g.eventDate) >= today,
  );
  return filterByStarted(current, false);
}
