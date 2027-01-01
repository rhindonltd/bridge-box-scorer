import { z } from "zod";

/**
 * The rounds an American Whist, Thurner or Stagger of `teams` teams plays:
 * every round, so each team meets every other (teams − 1). A shorter session
 * would leave matches with only one room played.
 */
export function roundsToMeetEveryTeam(teams: number): number {
  return teams - 1;
}
/** An American Whist's team count: odd and at least 3, one table per team. */
const americanWhistTeamCount = z
  .number()
  .int()
  .min(3)
  .refine(
    (teams) => teams % 2 === 1,
    "American Whist needs an odd number of teams",
  );
/** Whether an American Whist teams movement can be built for `teams` teams. */
export function isAmericanWhistTeamCount(teams: number): boolean {
  return americanWhistTeamCount.safeParse(teams).success;
}
/**
 * American Whist teams setup: the team count (see
 * {@link isAmericanWhistTeamCount}) and boards per round. It always plays
 * every round ({@link roundsToMeetEveryTeam}).
 */
export const americanWhistTeamsSpecSchema = z.object({
  teams: americanWhistTeamCount,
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
 * A Thurner's team count: even, at least 6, and teams − 1 not a multiple of
 * 3, one table per team.
 */
const thurnerTeamCount = z
  .number()
  .int()
  .min(6)
  .refine(
    (teams) => teams % 2 === 0 && (teams - 1) % 3 !== 0,
    "A Thurner needs an even number of teams, with teams − 1 not a multiple of 3",
  );
/** Whether a Thurner can be built for `teams` teams. */
export function isThurnerTeamCount(teams: number): boolean {
  return thurnerTeamCount.safeParse(teams).success;
}
/**
 * Thurner teams setup: the team count (see {@link isThurnerTeamCount}) and
 * boards per round. It always plays every round
 * ({@link roundsToMeetEveryTeam}).
 */
export const thurnerTeamsSpecSchema = z.object({
  teams: thurnerTeamCount,
  boardsPerRound: z.number().int().positive(),
});
/** A Stagger's team count: even and at least 4, one table per team. */
const staggerTeamCount = z
  .number()
  .int()
  .min(4)
  .refine(
    (teams) => teams % 2 === 0,
    "A Stagger needs an even number of teams",
  );
/** Whether a Stagger can be built for `teams` teams. */
export function isStaggerTeamCount(teams: number): boolean {
  return staggerTeamCount.safeParse(teams).success;
}
/**
 * Stagger teams setup: the team count (see {@link isStaggerTeamCount}) and
 * boards per round. It always plays every round
 * ({@link roundsToMeetEveryTeam}).
 */
export const staggerTeamsSpecSchema = z.object({
  teams: staggerTeamCount,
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
