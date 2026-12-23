import { and, eq } from "drizzle-orm";
import { Db } from "@/db/games";
import { boards } from "@/db/games/tables/boards";

/** What a result submission needs to know about the board it targets. */
export interface BoardState {
  status: string | null;
  directorOverrideResult: string | null;
}

/**
 * The status and director ruling of one board row, or null when no board row
 * exists for that (section, round, table, board). The submit and withdraw
 * handlers use it to refuse a board that is not in play, is a sit-out, or
 * already has a result.
 */
export async function getBoardState(
  db: Db,
  where: {
    section: string;
    roundNumber: number;
    tableNumber: number;
    boardNumber: number;
  },
): Promise<BoardState | null> {
  const row = await db
    .select({
      status: boards.status,
      directorOverrideResult: boards.directorOverrideResult,
    })
    .from(boards)
    .where(
      and(
        eq(boards.section, where.section),
        eq(boards.roundNumber, where.roundNumber),
        eq(boards.tableNumber, where.tableNumber),
        eq(boards.boardNumber, where.boardNumber),
      ),
    )
    .get();
  return row ?? null;
}
