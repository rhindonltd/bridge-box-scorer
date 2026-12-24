/**
 * How many search steps a Swiss draw may take before it settles for the best
 * draw found so far. About 150 ms on the appliance: a normal draw finishes in
 * a few thousand steps, but a large late-round field whose history leaves no
 * repeat-free draw can make the exhaustive search run for minutes, and the
 * draw runs on the same single process that serves every device.
 */
const PAIR_UP_SEARCH_BUDGET = 2_000_000;

/**
 * Pair up a list in standing order, preferring to avoid repeat opponents. The
 * shared search behind the Swiss Pairs and Swiss Teams draws.
 *
 * The ideal draw is adjacent places (1v2, 3v4, ...). A depth-first search
 * tries, for the first unpaired entry, its nearest-ranked available partner
 * first, backtracking when a branch leaves a later entry with no repeat-free
 * partner, and keeps the assignment with the fewest repeats. It stops at the
 * first repeat-free draw (which is the preferred one), or when it has used
 * `budget` steps, keeping the fewest-repeats draw found by then. The first
 * branch always reaches a complete draw in a handful of steps, so there is
 * always one to return.
 *
 * `ordered` must have an even length (callers remove a bye or three-way
 * first). `hadRepeat` is whether the returned draw repeats an earlier
 * opponent: within the budget that means no repeat-free draw exists.
 */
export function pairUp<Id, Match>(
  ordered: readonly Id[],
  isRepeat: (a: Id, b: Id) => boolean,
  makeMatch: (a: Id, b: Id) => Match,
  budget: number = PAIR_UP_SEARCH_BUDGET,
): { matches: Match[]; hadRepeat: boolean } {
  const n = ordered.length;
  const used = new Array<boolean>(n).fill(false);
  let bestMatches: Match[] = [];
  let bestRepeats = Number.POSITIVE_INFINITY;
  let steps = 0;
  const current: Match[] = [];
  // Whether to stop searching: a repeat-free draw was found, or the budget
  // is spent with a draw in hand.
  const done = () =>
    bestRepeats === 0 || (steps >= budget && bestRepeats !== Infinity);
  const search = (placed: number, repeats: number): void => {
    steps++;
    // Prune: this branch can't beat the best complete draw found so far.
    if (repeats >= bestRepeats) return;
    if (placed === n) {
      bestMatches = current.slice();
      bestRepeats = repeats;
      return;
    }
    // First unpaired entry (highest-ranked remaining).
    let i = 0;
    while (used[i]) i++;
    used[i] = true;
    // Try partners in nearest-rank order so the preferred draw is found first.
    for (let j = i + 1; j < n && !done(); j++) {
      if (used[j]) continue;
      used[j] = true;
      current.push(makeMatch(ordered[i], ordered[j]));
      search(placed + 2, repeats + (isRepeat(ordered[i], ordered[j]) ? 1 : 0));
      current.pop();
      used[j] = false;
    }
    used[i] = false;
  };
  search(0, 0);
  return { matches: bestMatches, hadRepeat: bestRepeats > 0 };
}
