import { computeCrossImps, prepare } from "@/modules/scoring/traveller/common";
import { PairLine } from "./common";
import {
  artificialImps,
  classifyOutcome,
  componentCrossImps,
  readAssignedOutcome,
} from "./assigned";
export type XimpLine = PairLine & {
  score: number | null;
  nsCrossImps: number;
  ewCrossImps: number;
};

/**
 * Cross-IMPs (Butler average): each real line is IMPed against every OTHER real
 * line and averaged. Director-assigned lines do not carry a comparable raw
 * table score, so they are excluded from the real lines' comparison set (the
 * real lines are scored exactly as if the assigned lines were absent). Assigned
 * lines are then valued against the real field: an artificial adjusted score
 * awards ±3 / 0 by side; a weighted assigned score awards the weight-average of
 * each component's cross-IMPs against the real field.
 */
export function scoreXIMP(board: number, lines: PairLine[]): XimpLine[] {
  const prepared = prepare(board, lines);

  // Real raw scores only — the comparison datum for cross-IMPs.
  const realScores = prepared
    .filter(
      (p) => p.score !== null && classifyOutcome(p.line.outcome) === "real",
    )
    .map((p) => p.score!);

  return prepared.map(({ line, score }): XimpLine => {
    const assigned = readAssignedOutcome(board, line.outcome);
    if (assigned.kind === "artificial") {
      return {
        ...line,
        score: null,
        nsCrossImps: artificialImps(assigned.ns),
        ewCrossImps: artificialImps(assigned.ew),
      };
    }
    if (assigned.kind === "weighted") {
      // Each component is cross-IMPed against the real field (not including
      // itself), then weight-averaged.
      const nsCrossImps = assigned.components.reduce(
        (acc, c) => acc + c.weight * componentCrossImps(c.score, realScores),
        0,
      );
      return {
        ...line,
        score: null,
        nsCrossImps,
        ewCrossImps: -nsCrossImps,
      };
    }

    if (score === null) {
      return { ...line, score: null, nsCrossImps: 0, ewCrossImps: 0 };
    }

    // Real line: average IMP vs every OTHER real score. `computeCrossImps`
    // sums the pairwise IMPs (the self-term score - score contributes 0), so
    // the comparison count is the other real scores: realScores.length - 1.
    const comparisons = realScores.length - 1;
    const imp =
      comparisons > 0 ? computeCrossImps(score, realScores) / comparisons : 0;

    return {
      ...line,
      score,
      nsCrossImps: imp,
      ewCrossImps: -imp,
    };
  });
}
