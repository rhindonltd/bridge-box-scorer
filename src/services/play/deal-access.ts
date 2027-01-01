import "server-only";

import type { Db } from "@/db/game";
import { findBoardCopies } from "@/db/game/queries/boards";
import { findSeatAnchorId } from "@/db/game/queries/seat-occupancy";
import type { PairSeat } from "@/model/participants";
import { hasPlayedBoard } from "@/modules/play-flow";

/**
 * Whether the pair holding `seat` has played `boardNumber`. Reads the seat's
 * pair and the board's rows; play-flow's `hasPlayedBoard` decides. The
 * test is by the seat, so a substitute pair holding a seat after a handover
 * has played what the seat has played.
 */
export async function hasPairPlayedBoard(
  db: Db,
  boardNumber: number,
  seat: string,
): Promise<boolean> {
  const pairId = await findSeatAnchorId(db, seat as PairSeat);
  if (pairId === null) return false;
  return hasPlayedBoard(await findBoardCopies(db, boardNumber), pairId);
}
