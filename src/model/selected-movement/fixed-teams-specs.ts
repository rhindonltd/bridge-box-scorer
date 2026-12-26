import { z } from "zod";

/**
 * American Whist teams setup: the team count (odd, at least 3, one table per
 * team) and boards per round. It always plays every round (teams − 1), as a
 * shorter session would leave matches with only one room played.
 */
export const americanWhistTeamsSpecSchema = z.object({
  teams: z
    .number()
    .int()
    .min(3)
    .refine(
      (teams) => teams % 2 === 1,
      "American Whist needs an odd number of teams",
    ),
  boardsPerRound: z.number().int().positive(),
});

/**
 * Circulation teams setup: the boards per round (one match), which the four
 * tables share out evenly at the start of the round, so a multiple of 4. The
 * team count is always 4 and it always plays 3 rounds.
 */
export const circulationTeamsSpecSchema = z.object({
  boardsPerRound: z
    .number()
    .int()
    .positive()
    .refine(
      (boards) => boards % 4 === 0,
      "A Circulation needs a multiple of 4 boards per round",
    ),
});

/**
 * Thurner teams setup: the team count (even, at least 6, and teams − 1 not a
 * multiple of 3, one table per team) and boards per round. It always plays
 * every round (teams − 1).
 */
export const thurnerTeamsSpecSchema = z.object({
  teams: z
    .number()
    .int()
    .min(6)
    .refine(
      (teams) => teams % 2 === 0 && (teams - 1) % 3 !== 0,
      "A Thurner needs an even number of teams, with teams − 1 not a multiple of 3",
    ),
  boardsPerRound: z.number().int().positive(),
});

/**
 * Stagger teams setup: the team count (even, at least 4, one table per team)
 * and boards per round. It always plays every round (teams − 1).
 */
export const staggerTeamsSpecSchema = z.object({
  teams: z
    .number()
    .int()
    .min(4)
    .refine(
      (teams) => teams % 2 === 0,
      "A Stagger needs an even number of teams",
    ),
  boardsPerRound: z.number().int().positive(),
});

/**
 * Head-to-head teams setup: the boards per stanza (one round), even so the two
 * tables can swap halves. Always two teams and two stanzas.
 */
export const headToHeadTeamsSpecSchema = z.object({
  boardsPerRound: z
    .number()
    .int()
    .positive()
    .refine(
      (boards) => boards % 2 === 0,
      "A head-to-head needs an even number of boards per stanza",
    ),
});
