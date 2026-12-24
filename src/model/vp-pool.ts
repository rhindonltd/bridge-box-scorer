/**
 * Victory Points shared between the two sides of a match: a full match is
 * scored out of 20 VP (WBF continuous scale, EBU White Book §3.3), a half
 * match out of 10 (a Swiss Pairs "2 half matches" comparison, or a Swiss
 * Teams short triple).
 */
export const FULL_MATCH_VP = 20;
export const HALF_MATCH_VP = 10;

/** The VP a match's two sides share: a full or a half match. */
export type VpPool = typeof FULL_MATCH_VP | typeof HALF_MATCH_VP;
