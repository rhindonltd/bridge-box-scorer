import "server-only";

import { requireGameDb } from "@/db/game";
import { boardSubmissions } from "@/db/game/tables/submissions";
import { NewBoardSubmission } from "@/db/game/tables/submissions";

export async function createBoardSubmission(
  gameId: string,
  boardSubmission: NewBoardSubmission,
) {
  const db = requireGameDb(gameId);

  await db
    .insert(boardSubmissions)
    .values(boardSubmission)
    .onConflictDoUpdate({
      target: [
        boardSubmissions.section,
        boardSubmissions.roundNumber,
        boardSubmissions.tableNumber,
        boardSubmissions.side,
      ],
      set: {
        boardNumber: boardSubmission.boardNumber,
        result: boardSubmission.result,
        lead: boardSubmission.lead ?? null,
      },
    });
}
