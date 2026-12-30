import { z } from "zod";

/**
 * Setup parameters for a Swiss Teams movement. A team is the two pairs seated
 * at one home table, so `teams` equals the table count. Like Swiss Pairs there
 * is no per-round layout: round 1 is a random draw and later rounds are drawn
 * from standings, so all that is stored is the team count, the number of rounds
 * to play, and the boards played per round (which fixes each round's board
 * range).
 *
 * An odd team count is handled per `oddHandling`: "BYE" (the default) sits one
 * team out each round (the bottom table in round 1, then the lowest-ranked team
 * without a prior bye); "TRIPLE" resolves the odd team with a three-way per the
 * per-round `oddRoundPlan` (a bye, a short triple, or part of a long triple).
 * An even count ignores both. See `docs/swiss-teams-triples-design.md`.
 */
const swissTeamsOddHandlingSchema = z.enum(["BYE", "TRIPLE"]);

/**
 * How a single Swiss Teams round resolves the odd team, under "TRIPLE":
 * - "BYE": one team sits the round out (average-plus), as under plain "BYE".
 * - "SHORT": a short triple — three teams play a round-robin of three
 *   head-to-head half-matches within the one round.
 * - { kind: "LONG"; group }: part of a long triple — the three teams play the
 *   same round-robin over FULL boards, spread across two consecutive rounds. A
 *   long triple's two rounds share the same `group` id so its halves are
 *   unambiguously linked (even when two long triples sit back to back).
 */
const swissTeamsOddRoundSchema = z.union([
  z.literal("BYE"),
  z.literal("SHORT"),
  z.object({
    kind: z.literal("LONG"),
    group: z.number().int().nonnegative(),
  }),
]);

export const swissTeamsSpecSchema = z
  .object({
    teams: z.number().int().positive(),
    rounds: z.number().int().positive(),
    boardsPerRound: z.number().int().positive(),
    /**
     * How an odd team count is resolved. Defaults to "BYE". Only meaningful when
     * `teams` is odd.
     */
    oddHandling: swissTeamsOddHandlingSchema.optional(),
    /**
     * The per-round odd-field plan, one entry per round, set at setup. Only used
     * (and only required) when `oddHandling === "TRIPLE"`, in which case its
     * length must equal `rounds`. Each entry resolves that round's odd team with
     * a bye, a short triple, or (as two adjacent same-`group` LONG entries) a
     * long triple. (For "BYE" or an even field it is omitted.)
     */
    oddRoundPlan: z.array(swissTeamsOddRoundSchema).optional(),
  })
  .superRefine((spec, ctx) => {
    if (spec.oddHandling !== "TRIPLE") {
      if (spec.oddRoundPlan !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "oddRoundPlan is only valid when oddHandling is TRIPLE",
          path: ["oddRoundPlan"],
        });
      }
      return;
    }

    // Under TRIPLE the plan is required and must cover exactly the rounds.
    const plan = spec.oddRoundPlan;
    if (!plan || plan.length !== spec.rounds) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "oddRoundPlan must have exactly one entry per round when oddHandling is TRIPLE",
        path: ["oddRoundPlan"],
      });
      return;
    }

    // Each LONG group id must appear in EXACTLY two positions, and those two
    // must be adjacent (rounds R and R+1) — one long triple = two consecutive
    // rounds.
    const longPositions = new Map<number, number[]>();
    plan.forEach((entry, i) => {
      if (typeof entry === "object" && entry.kind === "LONG") {
        const list = longPositions.get(entry.group) ?? [];
        list.push(i);
        longPositions.set(entry.group, list);
      }
    });
    for (const [group, positions] of longPositions) {
      if (positions.length !== 2 || positions[1] !== positions[0] + 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `LONG group ${group} must occupy exactly two adjacent rounds`,
          path: ["oddRoundPlan"],
        });
      }
    }
  });

export type SwissTeamsMovementSpec = z.infer<typeof swissTeamsSpecSchema>;

/** One round's odd-team resolution in a Swiss Teams plan. */
export type SwissTeamsOddRound = z.infer<typeof swissTeamsOddRoundSchema>;
