import type { OverallScore } from "@/model/leaderboard";

/** `Omit` applied to each member of a union, so the union survives. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

/**
 * An overall line before places are assigned: every scoring variant, without
 * its `rank` and `tied`. A ranked line is assignable to it, so these helpers
 * serve both a finished line and one about to be (re-)ranked.
 */
export type UnrankedOverallLine = DistributiveOmit<
  OverallScore["lines"][number],
  "rank" | "tied"
>;

/** The id a line is ranked under: `pairId` (pairs) or `teamId` (teams). */
export function overallLineId(line: UnrankedOverallLine): string {
  return "pairId" in line ? line.pairId : line.teamId;
}

/**
 * The value a line is ranked on, highest first. Mirrors each overall scorer's
 * own sort key, so re-ranking a set of lines reproduces the original order:
 *   MP → percentage (totalMP / maxMP); XIMP → crossImps; SWISS_VP → totalVP;
 *   IMP_AGG → totalImps; BAM / PAB → totalWon.
 *
 * Each `in` check narrows the line type, so adding a scoring variant makes the
 * final `return` a type error until it is handled here.
 */
export function overallLineRankValue(line: UnrankedOverallLine): number {
  if ("totalMP" in line) {
    // No matchpoints available yet (maxMP 0): rank at the 50% it is shown at.
    return line.maxMP > 0 ? line.totalMP / line.maxMP : 0.5;
  }
  if ("crossImps" in line) return line.crossImps;
  if ("totalVP" in line) return line.totalVP;
  if ("totalImps" in line) return line.totalImps;
  return line.totalWon;
}
