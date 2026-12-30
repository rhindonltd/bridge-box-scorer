import { prepare } from "@/modules/scoring/traveller/common";
import { PairLine } from "./common";
import {
  classifyOutcome,
  matchpointsAgainst,
  neuberg,
  readAssignedOutcome,
} from "./assigned";
export type MatchpointLine = PairLine & {
  score: number | null;
  maxMatchPoints: number;
  nsMatchPoints: number;
  ewMatchPoints: number;
};

/**
 * Matchpoint a board under convention (b): director-assigned lines (artificial
 * adjusted `A<ns>/<ew>` and weighted assigned `W…`) occupy a seat in the field,
 * so the board's matchpoint maximum is `2*(N-1)` over ALL lines, and the real
 * played lines are scored over the full field via a Neuberg adjustment (not
 * over only themselves).
 *
 * - Real line: matchpointed against the other real lines, then Neuberg-scaled
 *   from `realLines-1` comparisons up to the full `N-1`.
 * - Artificial line: awarded `pct/100 * max` directly for each side.
 * - Weighted line: each component is matchpointed against the real field (then
 *   Neuberg-scaled to the full field) and the results are weight-averaged.
 */
export function scoreMP(board: number, lines: PairLine[]): MatchpointLine[] {
  const prepared = prepare(board, lines);

  // Partition into real (scorable raw result) and assigned (director ruling).
  const realLines = prepared.filter(
    (p) => p.score !== null && classifyOutcome(p.line.outcome) === "real",
  );
  const assignedLines = prepared.flatMap((p) => {
    const assigned = readAssignedOutcome(board, p.line.outcome);
    return assigned.kind === "real" ? [] : [{ ...p, assigned }];
  });

  const totalLines = realLines.length + assignedLines.length;

  // Nothing to score.
  if (totalLines === 0) return [];

  // A single line (real or assigned) has no field to be measured against:
  // max = 0 and everyone gets 0 (a neutered board), matching the prior
  // single-result behaviour.
  if (totalLines === 1) {
    const only = realLines[0] ?? assignedLines[0];
    return [
      {
        ...only.line,
        score: only.score,
        maxMatchPoints: 0,
        nsMatchPoints: 0,
        ewMatchPoints: 0,
      },
    ];
  }

  const max = 2 * (totalLines - 1);
  const realScores = realLines.map((p) => p.score!);

  const result: MatchpointLine[] = [];

  // --- Real played lines: matchpoint vs other reals, Neuberg to full field ---
  // Neuberg scales from the number of RESULTS the line was actually compared
  // in (the real lines) up to the number on the board (every line). Passing
  // comparison counts (results − 1) instead over-scales the line — with 2 real
  // lines and 1 AVE line the top would score 6 on a top of 4, and the bottom's
  // opponents −2.
  for (const entry of realLines) {
    const score = entry.score!;
    // NS matchpoints over the OTHER real lines (exclude this entry once).
    const otherScores = withoutOne(realScores, score);
    const rawNs = matchpointsAgainst(score, otherScores);

    const nsMatchPoints =
      realLines.length > 1
        ? neuberg(rawNs, realLines.length, totalLines)
        : // No other real line to compare against: this line is measured only
          // against assigned lines, which carry no comparable raw score. Give
          // it the field average (half of max) so it is neither rewarded nor
          // penalised by the ruling.
          max / 2;

    const ewMatchPoints = max - nsMatchPoints;

    result.push({
      ...entry.line,
      score,
      maxMatchPoints: max,
      nsMatchPoints,
      ewMatchPoints,
    });
  }

  // --- Assigned lines ---
  for (const entry of assignedLines) {
    if (entry.assigned.kind === "artificial") {
      const { ns, ew } = entry.assigned;
      result.push({
        ...entry.line,
        score: null,
        maxMatchPoints: max,
        // Multiply before dividing so a whole percentage of the top is exact
        // (60 * 6 / 100 = 3.6, where 0.6 * 6 = 3.5999999999999996).
        nsMatchPoints: (ns * max) / 100,
        ewMatchPoints: (ew * max) / 100,
      });
      continue;
    }

    // Weighted: average each component's matchpoints vs the real field.
    const { components } = entry.assigned;
    let nsMatchPoints: number;
    if (realLines.length === 0) {
      // No real field to compare against — award the field average.
      nsMatchPoints = max / 2;
    } else {
      // Each component is matchpointed against ALL real lines as if it were
      // one more result on the board (so the field it was compared in has
      // `realLines.length + 1` results), then Neuberg-scaled to the full field.
      nsMatchPoints = components.reduce((acc, c) => {
        const raw = matchpointsAgainst(c.score, realScores);
        const scaled = neuberg(raw, realLines.length + 1, totalLines);
        return acc + c.weight * scaled;
      }, 0);
    }

    result.push({
      ...entry.line,
      score: null,
      maxMatchPoints: max,
      nsMatchPoints,
      ewMatchPoints: max - nsMatchPoints,
    });
  }

  return result;
}

/** Return a copy of `scores` with a single occurrence of `value` removed. */
function withoutOne(scores: number[], value: number): number[] {
  const out: number[] = [];
  let removed = false;
  for (const s of scores) {
    if (!removed && s === value) {
      removed = true;
      continue;
    }
    out.push(s);
  }
  return out;
}
