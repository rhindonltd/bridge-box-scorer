import type { BoardOutcome } from "@/model/score";
import { isAssignedOutcome } from "@/model/adjusted-score";
import {
  ScoreCell,
  numberCell,
  textCell,
} from "@/modules/results-views/table/score-table";

/**
 * The lines a traveller shows, ordered by the NS figure the board gives each
 * one (`nsFigure`: NS matchpoints, IMPs or cross-IMPs), highest first. Played
 * results then run in NS-score order, and a director-assigned line (adjusted
 * `A60/40` or a weighted score) sits where its award puts it. An assigned line
 * has no raw score but counts in the field, so leaving it out would hide why
 * the played lines scored what they did. Equal figures fall back to the raw
 * NS score, highest first, with an assigned line after a played one. A line
 * still to be played (no score, not assigned) is left out.
 */
export function travellerRows<
  L extends { score: number | null; outcome: BoardOutcome },
>(lines: L[], nsFigure: (line: L) => number): L[] {
  return lines
    .filter((l) => l.score !== null || isAssignedOutcome(l.outcome))
    .sort((a, b) => nsFigure(b) - nsFigure(a) || byRawScore(a, b));
}

/** Higher raw NS score first; a line with no raw score after one with. */
function byRawScore(
  a: { score: number | null },
  b: { score: number | null },
): number {
  if (a.score === null) return b.score === null ? 0 : 1;
  if (b.score === null) return -1;
  return b.score - a.score;
}

/** The NS Score cell: the raw score, or blank for an assigned line. */
export function nsScoreCell(score: number | null): ScoreCell {
  return score === null ? textCell("") : numberCell(score);
}
