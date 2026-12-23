import "server-only";
import { eq } from "drizzle-orm";
import { games } from "@/db/game-index/schema";
import { getDb } from "@/db/game-index";

/** Remove a game's row from the game index. */
export async function deleteBridgeGame(gameId: string): Promise<void> {
  await getDb().delete(games).where(eq(games.gameId, gameId));
}
