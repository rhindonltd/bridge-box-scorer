import { getVulnerability } from "@/model/vulnerability";
import { decodeOutcome } from "@/model/outcome";
import { ImpTable } from "./imp-table";
import { BoardOutcome } from "@/model/score";
import { scoreContract } from "./score";

/* =========================
   CORE SCORING HELPERS
========================= */

export function outcomeToScore(
  board: number,
  outcome: BoardOutcome,
): number | null {
  const decoded = decodeOutcome(outcome);
  if (decoded.kind === "passedOut") return 0;
  // A board not played, or valued by a ruling, has no table score.
  if (decoded.kind !== "played") return null;
  return scoreContract(decoded.contract, getVulnerability(board));
}

export function prepare<T extends { outcome: BoardOutcome }>(
  board: number,
  lines: T[],
) {
  return lines.map((line) => ({
    line,
    score: outcomeToScore(board, line.outcome),
  }));
}

export function computeImps(score: number) {
  return ImpTable.calculateImps(score);
}

export function computeCrossImps(score: number, valid: number[]) {
  return valid.reduce((acc, s) => acc + ImpTable.calculateImps(score - s), 0);
}
