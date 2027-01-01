import { describe, it, expect } from "vitest";
import {
  americanWhistTeamsSpecSchema,
  isAmericanWhistTeamCount,
  isStaggerTeamCount,
  isThurnerTeamCount,
  roundsToMeetEveryTeam,
  staggerTeamsSpecSchema,
  thurnerTeamsSpecSchema,
} from "./fixed-teams-specs";

const upTo40 = Array.from({ length: 41 }, (_, n) => n);
const valid = (rule: (teams: number) => boolean) => upTo40.filter(rule);

describe("team-count rules", () => {
  it("lets an American Whist have an odd count of at least 3", () => {
    expect(valid(isAmericanWhistTeamCount)).toEqual(
      upTo40.filter((n) => n >= 3 && n % 2 === 1),
    );
  });

  it("lets a Thurner have an even count of at least 6 with teams − 1 not a multiple of 3", () => {
    expect(valid(isThurnerTeamCount)).toEqual([
      6, 8, 12, 14, 18, 20, 24, 26, 30, 32, 36, 38,
    ]);
  });

  it("lets a Stagger have an even count of at least 4", () => {
    expect(valid(isStaggerTeamCount)).toEqual(
      upTo40.filter((n) => n >= 4 && n % 2 === 0),
    );
  });

  it.each([
    ["American Whist", isAmericanWhistTeamCount, 3.5],
    ["Thurner", isThurnerTeamCount, 6.5],
    ["Stagger", isStaggerTeamCount, 4.5],
  ])("refuses a fractional %s team count", (_, rule, teams) => {
    expect(rule(teams)).toBe(false);
    expect(rule(NaN)).toBe(false);
    expect(rule(Infinity)).toBe(false);
  });

  it.each([
    ["American Whist", americanWhistTeamsSpecSchema, isAmericanWhistTeamCount],
    ["Thurner", thurnerTeamsSpecSchema, isThurnerTeamCount],
    ["Stagger", staggerTeamsSpecSchema, isStaggerTeamCount],
  ] as const)(
    "the %s setup schema accepts exactly the counts its rule allows",
    (_, schema, rule) => {
      for (const teams of [...upTo40, 4.5, 7.5]) {
        expect(schema.safeParse({ teams, boardsPerRound: 2 }).success).toBe(
          rule(teams),
        );
      }
    },
  );
});

describe("roundsToMeetEveryTeam", () => {
  it("plays teams − 1 rounds so each team meets every other", () => {
    expect([3, 4, 5, 6, 8, 14].map(roundsToMeetEveryTeam)).toEqual([
      2, 3, 4, 5, 7, 13,
    ]);
  });
});
