/**
 * Weight arithmetic for a weighted assigned score (Law 12C1c). Weights may
 * carry two decimal places (a 33.33 / 33.33 / 33.34 split), so totals are
 * kept in whole hundredths of a percent to avoid binary-float drift, and shown
 * to two decimal places.
 */

/** The weight entered so far, and what is left to reach 100%. */
export function weightTotals(weights: number[]): {
  total: number;
  remaining: number;
} {
  const cents = weights.reduce((sum, w) => sum + Math.round(w * 100), 0);
  return { total: cents / 100, remaining: (10000 - cents) / 100 };
}

/**
 * A typed weight, rounded to two decimal places and kept between the smallest
 * allowed weight (0.01%) and what is left.
 */
export function clampWeight(weight: number, remaining: number): number {
  const rounded = Math.round(weight * 100) / 100;
  return Math.min(Math.max(0.01, rounded), remaining);
}
