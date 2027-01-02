import { isFinalisedBoardStatus } from "@/model/game-types";
import type { Absences } from "@/model/absence";
import { isAbsentRow, type AbsenceBoardRow } from "./absence";

/** The board-row facts that decide whether a board still needs a result. */
export interface ResolutionRow extends AbsenceBoardRow {
  status: string | null;
  ruling: string | null;
}

/**
 * Whether a board row no longer needs a result: a finalising status, a
 * match-level ruling, or a pair on it is absent (design §11, including a
 * still-empty expected-late seat, whose boards cannot be played while it is
 * empty). The results summary and the outstanding-boards list both use it, so
 * the two always agree.
 */
export function isResolvedRow(row: ResolutionRow, absences: Absences): boolean {
  return (
    isFinalisedBoardStatus(row.status) ||
    row.ruling != null ||
    isAbsentRow(row, absences)
  );
}
