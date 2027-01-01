import { computeImps, prepare } from "@/modules/scoring/traveller/common";
import { PairLine } from "./common";
import { artificialImps, readAssignedOutcome } from "./assigned";
export type ImpLine = PairLine & {
  score: number | null;
  nsImps: number;
  ewImps: number;
};

/**
 * Butler (datum-less) IMPs per line. Director-assigned lines are valued
 * independently of the field, matching the fixed-award convention used at
 * export: an artificial adjusted score awards ±3 / 0 IMPs by side, and a
 * weighted assigned score awards the weight-average of each component's Butler
 * IMPs. Real lines are unchanged (each IMPed on its own raw score).
 */
export function scoreIMP(board: number, lines: PairLine[]): ImpLine[] {
  const prepared = prepare(board, lines);

  return prepared.map(({ line, score }) => {
    const assigned = readAssignedOutcome(board, line.outcome);
    if (assigned.kind === "artificial") {
      return {
        ...line,
        score: null,
        nsImps: artificialImps(assigned.ns),
        ewImps: artificialImps(assigned.ew),
      };
    }
    if (assigned.kind === "weighted") {
      const nsImps = assigned.components.reduce(
        // Each component is valued at its Butler (datum-less) IMPs.
        (acc, c) => acc + c.weight * computeImps(c.score),
        0,
      );
      return {
        ...line,
        score: null,
        nsImps: Math.max(0, nsImps),
        ewImps: Math.max(0, -nsImps),
      };
    }

    if (score === null) {
      return { ...line, score: null, nsImps: 0, ewImps: 0 };
    }

    const imp = computeImps(score);

    return {
      ...line,
      score,
      nsImps: Math.max(0, imp),
      ewImps: Math.max(0, -imp),
    };
  });
}
