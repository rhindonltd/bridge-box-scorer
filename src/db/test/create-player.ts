import "server-only";

import { requireGameDb } from "@/db/game";
import { NewPlayer, Player, players } from "@/db/game/tables/players";

export async function createPlayer(
  gameId: string,
  item: NewPlayer,
): Promise<Player> {
  const db = await requireGameDb(gameId);

  const result = await db.insert(players).values(item).returning();
  return result[0];
}
