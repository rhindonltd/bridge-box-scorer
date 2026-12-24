/**
 * Rounding for showing a score. Scores are kept at full precision while they
 * are computed and summed; these helpers only tidy a figure for a screen or a
 * file, so a director's adjusted 60% of a top of 6 shows as `3.6`, not
 * `3.5999999999999996`.
 */

/** `value` rounded to at most two decimal places, as a number. */
export function roundToTwoDecimals(value: number): number {
  return Number(value.toFixed(2));
}

/** `value` as text: whole numbers as-is, otherwise up to two decimals. */
export function formatUpToTwoDecimals(value: number): string {
  return `${roundToTwoDecimals(value)}`;
}
