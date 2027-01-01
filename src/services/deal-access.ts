import "server-only";

import type { Db } from "@/db/games";
import { findBoardCopies } from "@/db/games/queries/boards";
import { findSeatAnchorId } from "@/db/games/queries/seat-occupancy";
import type { PairSeat } from "@/model/participants";
import { decodeOutcome } from "@/model/outcome";

/** Whether a stored board result records that the board was really played. */
function recordsPlay(result: string | null): boolean {
  if (result === null) return false;
  const { kind } = decodeOutcome(result);
  return kind === "played" || kind === "passedOut";
}

/**
 * Whether the pair holding `seat` has played `boardNumber`: a result is
 * recorded for the pair on that board, and the result is a played contract or
 * a pass-out.
 *
 * A pair that was only assigned the board has not played it (a later round, or
 * a table it has not reached). Neither has one the director gave an artificial
 * or weighted score, or one recorded as not played or absent: those results do
 * not say the pair saw the hands. A result the players confirmed counts even if
 * the director later overrode it with an artificial score, because the pair
 * did play it.
 *
 * The result must be on the pair's own row of the board. A board played the
 * wrong way round (seats swapped) still counts for both pairs at the table.
 * The test is by the seat, so a substitute pair holding a seat after a handover
 * has played what the seat has played.
 */
export async function hasPairPlayedBoard(
  db: Db,
  boardNumber: number,
  seat: string,
): Promise<boolean> {
  const pairId = await findSeatAnchorId(db, seat as PairSeat);
  if (pairId === null) return false;
  const rows = await findBoardCopies(db, boardNumber);
  return rows.some(
    (row) =>
      (row.ns === pairId || row.ew === pairId) &&
      (recordsPlay(row.confirmedResult) ||
        recordsPlay(row.directorOverrideResult)),
  );
}
