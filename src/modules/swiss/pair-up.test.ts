import { describe, it, expect } from "vitest";
import { pairUp } from "./pair-up";

const asPair = (a: number, b: number) => [a, b] as const;

/** A repeat test from a list of earlier meetings. */
function met(...meetings: [number, number][]) {
  const keys = new Set(
    meetings.map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`),
  );
  return (a: number, b: number) =>
    keys.has(`${Math.min(a, b)}-${Math.max(a, b)}`);
}

describe("pairUp", () => {
  it("pairs adjacent places when nobody has met", () => {
    expect(pairUp([1, 2, 3, 4, 5, 6], met(), asPair)).toEqual({
      matches: [
        [1, 2],
        [3, 4],
        [5, 6],
      ],
      hadRepeat: false,
    });
  });

  it("moves down the order to avoid a repeat", () => {
    // 1 and 2 have met: 1 plays 3 instead, and 2 plays 4.
    expect(pairUp([1, 2, 3, 4], met([1, 2]), asPair)).toEqual({
      matches: [
        [1, 3],
        [2, 4],
      ],
      hadRepeat: false,
    });
  });

  it("settles for the fewest repeats when none can be avoided", () => {
    // Everyone has met everyone.
    const all = met([1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]);
    const { matches, hadRepeat } = pairUp([1, 2, 3, 4], all, asPair);
    expect(matches).toHaveLength(2);
    expect(hadRepeat).toBe(true);
  });

  it("finds a repeat-free draw that needs backtracking", () => {
    // The nearest-rank draw (1v2…) is blocked several ways deep; the only
    // repeat-free draw is 1v4, 2v3.
    const { matches, hadRepeat } = pairUp(
      [1, 2, 3, 4],
      met([1, 2], [1, 3], [2, 4], [3, 4]),
      asPair,
    );
    expect(matches).toEqual([
      [1, 4],
      [2, 3],
    ]);
    expect(hadRepeat).toBe(false);
  });

  it("returns an empty draw for an empty field", () => {
    expect(pairUp([], met(), asPair)).toEqual({
      matches: [],
      hadRepeat: false,
    });
  });

  it("stops at the budget with a complete draw, the fewest repeats found so far", () => {
    // Every pairing is a repeat except one perfect matching far from the
    // nearest-rank order: hard to find, so a tiny budget runs out first.
    const n = 12;
    const ids = Array.from({ length: n }, (_, i) => i);
    const fresh = new Set(ids.slice(0, n / 2).map((k) => `${k}-${n - 1 - k}`));
    const isRepeat = (a: number, b: number) =>
      !fresh.has(`${Math.min(a, b)}-${Math.max(a, b)}`);
    const cut = pairUp(ids, isRepeat, asPair, 50);
    expect(cut.matches).toHaveLength(n / 2);
    expect(new Set(cut.matches.flat()).size).toBe(n);
    expect(cut.hadRepeat).toBe(true);
    // With room to search, it finds the hidden repeat-free draw.
    expect(pairUp(ids, isRepeat, asPair).hadRepeat).toBe(false);
  });

  it("draws a large, heavily repeated field quickly", () => {
    // 30 pairs, each of whom has met everyone but one partner: without the
    // budget this search ran for well over ten seconds.
    const n = 30;
    const ids = Array.from({ length: n }, (_, i) => i);
    const fresh = new Set(ids.slice(0, n / 2).map((k) => `${k}-${n - 1 - k}`));
    const isRepeat = (a: number, b: number) =>
      !fresh.has(`${Math.min(a, b)}-${Math.max(a, b)}`);
    const started = Date.now();
    const { matches } = pairUp(ids, isRepeat, asPair);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(matches).toHaveLength(n / 2);
    expect(new Set(matches.flat()).size).toBe(n);
  });
});
