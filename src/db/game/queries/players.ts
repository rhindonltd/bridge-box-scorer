import "server-only";
import type { Db } from "@/db/game";
import { players, type Player } from "@/db/game/tables/players";

/** Every player row in the game. */
export function findAllPlayers(db: Db): Promise<Player[]> {
  return db.select().from(players);
}
