import { ARTIFICIAL_IMP_AWARD, AVE_PERCENT } from "@/model/artificial-score";
import type { WeightedComponent } from "@/model/adjusted-score";
import { decodeOutcome } from "@/model/outcome";
import { parsePlayedContract } from "@/model/result";
import { getVulnerability } from "@/model/vulnerability";
import { scoreContract } from "@/modules/scoring/traveller/score";
import { ImpTable } from "@/modules/scoring/traveller/imp-table";

/**
 * Scoring of director-assigned lines (artificial adjusted + weighted assigned)
 * under convention (b): an assigned line occupies a seat in the field, so it
 * counts towards the board's matchpoint maximum, and the real played lines are
 * matchpointed over the full field (with a Neuberg adjustment) rather than over
 * only themselves.
 *
 * See {@link import("@/model/adjusted-score")} for the two encodings.
 */

/** For IMP/XIMP, an assigned score maps to a fixed IMP swing per side. */
const ASSIGNED_IMP_AWARD = ARTIFICIAL_IMP_AWARD;

/** Classify a line's outcome. Real played lines score normally. */
export type AssignedKind = "artificial" | "weighted" | "real";

export function classifyOutcome(outcome: string): AssignedKind {
  switch (decodeOutcome(outcome).kind) {
    case "adjusted":
      return "artificial";
    case "weighted":
      return "weighted";
    default:
      return "real";
  }
}

/* ============================================================
   MATCHPOINTS (MP)
============================================================ */

/**
 * Matchpoint one raw score against a set of other raw scores, on the doubled
 * scale this codebase uses (each pair beaten = 2 MP, each tie = 1 MP). This is
 * the per-line comparison extracted from {@link scoreMP}, reused to value a
 * hypothetical line (a weighted component) against the real field without
 * mutating the field.
 *
 * `others` are the raw scores of the OTHER lines the score is compared against
 * (NS perspective). The returned value is the NS matchpoints over `others`.
 */
export function matchpointsAgainst(score: number, others: number[]): number {
  let mp = 0;
  for (const other of others) {
    if (score > other) mp += 2;
    else if (score === other) mp += 1;
  }
  return mp;
}

/**
 * Neuberg adjustment (EBU White Book §4.2.3.2): scale a line's matchpoints from
 * the field it was actually compared in up to the expected full field.
 *
 * Both sizes are numbers of RESULTS (lines on the board), not comparisons: a
 * board with `A` results has a top of `A - 1` on the single scale. The formula
 * is `M' = (M + 1) × E / A − 1`. `M` here is on the doubled scale this codebase
 * uses (top = `2 × (A − 1)`), so it is halved in and doubled back out.
 *
 * Property worth knowing: a top in the smaller field (`M = A − 1`) maps to
 * exactly the full-field top (`E − 1`), and a bottom (`M = 0`) to `E/A − 1` —
 * so a scaled line never leaves the board's `0..2(E−1)` range.
 */
export function neuberg(
  doubledMp: number,
  actualResults: number,
  expectedResults: number,
): number {
  if (actualResults <= 0) return 0;
  // Convert to the single scale (top = results − 1), apply Neuberg, double back.
  const single = doubledMp / 2;
  const adjustedSingle = (single + 1) * (expectedResults / actualResults) - 1;
  return adjustedSingle * 2;
}

/* ============================================================
   IMP / CROSS-IMP
============================================================ */

/** Fixed IMP award for an artificial adjusted score, by this side's percentage. */
export function artificialImps(percent: number): number {
  if (percent > AVE_PERCENT) return ASSIGNED_IMP_AWARD;
  if (percent < AVE_PERCENT) return -ASSIGNED_IMP_AWARD;
  return 0;
}

/** Butler IMPs for a raw score (datum-less), used to value weighted components. */
export function componentImps(score: number): number {
  return ImpTable.calculateImps(score);
}

/** Cross-IMPs for a raw score against a set of other raw scores (averaged). */
export function componentCrossImps(score: number, others: number[]): number {
  if (others.length === 0) return 0;
  const sum = others.reduce(
    (acc, other) => acc + ImpTable.calculateImps(score - other),
    0,
  );
  return sum / others.length;
}

/* ============================================================
   READING AN ASSIGNED OUTCOME
============================================================ */

/**
 * A line's outcome, read once into what scoring needs. Real played lines carry
 * no extra data; an artificial adjusted score carries each side's percentage;
 * a weighted assigned score carries its components as raw scores with weights
 * (fractions summing to 1).
 */
export type AssignedOutcome =
  | { kind: "real" }
  | { kind: "artificial"; ns: number; ew: number }
  | { kind: "weighted"; components: { weight: number; score: number }[] };

/** The raw score and weight of each weighted component, on this board. */
function scoreComponents(
  board: number,
  components: WeightedComponent[],
): { weight: number; score: number }[] {
  const vulnerability = getVulnerability(board);
  return components.map((c) => ({
    weight: c.weight / 100,
    score: scoreContract(parsePlayedContract(c.contract), vulnerability),
  }));
}

/**
 * Decode a line's outcome once, so a caller that needs the percentages or the
 * weighted components does not classify and then parse it a second time.
 */
export function readAssignedOutcome(
  board: number,
  outcome: string,
): AssignedOutcome {
  const decoded = decodeOutcome(outcome);
  if (decoded.kind === "adjusted") {
    return { kind: "artificial", ns: decoded.ns, ew: decoded.ew };
  }
  if (decoded.kind === "weighted") {
    return {
      kind: "weighted",
      components: scoreComponents(board, decoded.components),
    };
  }
  return { kind: "real" };
}
