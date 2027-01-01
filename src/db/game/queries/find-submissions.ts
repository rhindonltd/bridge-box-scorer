import {
  BoardSubmission,
  boardSubmissions,
} from "@/db/game/tables/submissions";
import { requireGameDb } from "@/db/game";
import { and, eq } from "drizzle-orm";

export async function findBoardSubmissions(
  gameId: string,
  section: string,
  table: number,
  round: number,
): Promise<BoardSubmission[]> {
  const db = requireGameDb(gameId);

  return db
    .select()
    .from(boardSubmissions)
    .where(
      and(
        eq(boardSubmissions.section, section),
        eq(boardSubmissions.tableNumber, table),
        eq(boardSubmissions.roundNumber, round),
      ),
    );
}
