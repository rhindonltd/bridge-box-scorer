import { z } from "zod";

/**
 * How an odd Swiss Pairs field is resolved each round:
 * - "BYE" (the default): one pair sits the whole round out, credited an
 *   average-plus result.
 * - "HALF_MATCHES": three pairs play "2 half matches" — one anchor pair plays
 *   the full round against a different opponent in each half, and the other two
 *   each play one half (and are compensated for the half they miss). See the
 *   "2 half matches" section of `src/modules/swiss/README.md`.
 *
 * Only meaningful when the pair count is odd. There is no "long" variant for
 * pairs (it would be equivalent to two byes).
 */
const swissPairsOddHandlingSchema = z.enum(["BYE", "HALF_MATCHES"]);

/** How a single Swiss Pairs round resolves the odd pair. */
const swissPairsOddRoundSchema = z.enum(["BYE", "HALF_MATCHES"]);

/**
 * Setup parameters for a Swiss Pairs movement. There is no per-round layout:
 * round 1 is positional and later rounds are drawn from standings, so all a
 * Swiss selection needs is the table count, the number of rounds to play, and
 * the boards played per round (which also fixes each round's board range).
 */
export const swissSpecSchema = z
  .object({
    tables: z.number().int().positive(),
    rounds: z.number().int().positive(),
    boardsPerRound: z.number().int().positive(),
    /**
     * Stable ids of pairs the director has marked as stationary: they keep their
     * round-1 table and direction for the whole event, and each round's drawn
     * opponent comes to them. Pair ids are the Swiss stable numbering — 1..tables
     * are the pairs that start North/South, tables+1..2*tables the pairs that
     * start East/West. Optional and defaults to none.
     *
     * This is the list in force NOW: the director may change it at any time,
     * including during the event, and the change applies to rounds drawn from
     * then on. Rounds already drawn keep the list they were drawn under — see
     * {@link stationaryEarlier} and {@link stationaryPairsForRound}.
     */
    stationaryPairs: z.array(z.number().int().positive()).optional(),
    /**
     * The stationary lists that applied to rounds already drawn when the
     * director later changed {@link stationaryPairs}. Each entry says "through
     * round N the list was `pairs`" (ascending, one per change). A round with
     * no entry covering it uses `stationaryPairs`. Written by the server when a
     * change is saved after play has begun (see {@link withStationaryHistory});
     * clients never need to send it.
     */
    stationaryEarlier: z
      .array(
        z.object({
          throughRound: z.number().int().positive(),
          pairs: z.array(z.number().int().positive()),
        }),
      )
      .optional(),
    /**
     * How an odd pair count is resolved. Defaults to "BYE". Only meaningful when
     * there is an odd number of pairs (i.e. one empty seat in the field).
     */
    oddHandling: swissPairsOddHandlingSchema.optional(),
    /**
     * The per-round odd-field plan, one entry per round, set at setup. Only used
     * (and only required) when `oddHandling === "HALF_MATCHES"`, in which case
     * its length must equal `rounds`. Each entry says whether that round resolves
     * the odd pair with a bye or a 2-half-matches group. (For "BYE" or an even
     * field it is omitted.)
     */
    oddRoundPlan: z.array(swissPairsOddRoundSchema).optional(),
  })
  .superRefine((spec, ctx) => {
    // The per-round plan is only meaningful under HALF_MATCHES, and must then
    // cover exactly the declared rounds.
    if (spec.oddHandling === "HALF_MATCHES") {
      if (!spec.oddRoundPlan || spec.oddRoundPlan.length !== spec.rounds) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "oddRoundPlan must have exactly one entry per round when oddHandling is HALF_MATCHES",
          path: ["oddRoundPlan"],
        });
      }
    } else if (spec.oddRoundPlan !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "oddRoundPlan is only valid when oddHandling is HALF_MATCHES",
        path: ["oddRoundPlan"],
      });
    }
  });

export type SwissMovementSpec = z.infer<typeof swissSpecSchema>;

/**
 * The stationary pairs that applied to `round` of a Swiss Pairs movement: the
 * list recorded for the earliest change that still covers that round, else the
 * current list. A round, once drawn, is a record of what happened — so a
 * mid-event change to the stationary list must not alter how an earlier round
 * is judged (e.g. when replaying it to look for mismatches).
 */
export function stationaryPairsForRound(
  swiss: Pick<SwissMovementSpec, "stationaryPairs" | "stationaryEarlier">,
  round: number,
): number[] {
  const covering = (swiss.stationaryEarlier ?? [])
    .filter((e) => round <= e.throughRound)
    .sort((a, b) => a.throughRound - b.throughRound)[0];
  return covering ? covering.pairs : (swiss.stationaryPairs ?? []);
}
/**
 * The stationary list with `pairId` flipped: removed if it was stationary,
 * added if not. Kept in ascending order so the stored spec is stable.
 */
export function toggleStationaryPair(
  stationaryPairs: readonly number[] | undefined,
  pairId: number,
): number[] {
  const current = new Set(stationaryPairs ?? []);
  if (current.has(pairId)) current.delete(pairId);
  else current.add(pairId);
  return Array.from(current).sort((a, b) => a - b);
}

/** One round's odd-pair resolution in a Swiss Pairs plan. */
export type SwissPairsOddRound = z.infer<typeof swissPairsOddRoundSchema>;
