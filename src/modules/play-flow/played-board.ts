import { decodeOutcome } from "@/model/outcome";

/** A board row as the has-played test reads it. */
export interface PlayedBoardRow {
  ns: string;
  ew: string;
  confirmedResult: string | null;
  directorOverrideResult: string | null;
}

/** Whether a stored board result records that the board was really played. */
function recordsPlay(result: string | null): boolean {
  if (result === null) return false;
  const { kind } = decodeOutcome(result);
  return kind === "played" || kind === "passedOut";
}

/**
 * Whether the pair `pairId` has played the board whose copies are `rows`: one
 * of the pair's own rows records a played contract or a pass-out.
 *
 * A pair that was only assigned the board has not played it (a later round, or
 * a table it has not reached). Neither has one the director gave an artificial
 * or weighted score, or one recorded as not played or absent: those results do
 * not say the pair saw the hands. A result the players confirmed counts even if
 * the director later overrode it with an artificial score, because the pair
 * did play it. A board played the wrong way round (seats swapped) still counts
 * for both pairs at the table, since the result is on their row either way.
 */
export function hasPlayedBoard(
  rows: readonly PlayedBoardRow[],
  pairId: string,
): boolean {
  return rows.some(
    (row) =>
      (row.ns === pairId || row.ew === pairId) &&
      (recordsPlay(row.confirmedResult) ||
        recordsPlay(row.directorOverrideResult)),
  );
}
