import { describe, it, expect } from "vitest";
import {
  defaultScoringTypeFor,
  isAwaitingPlayers,
  isScoringTypeFor,
} from "./game-types";

describe("isAwaitingPlayers", () => {
  it.each([null, "NOT_PLAYED", "PENDING_CONFIRMATION"])(
    "takes a result on a %s board",
    (status) => {
      expect(isAwaitingPlayers({ status, directorOverrideResult: null })).toBe(
        true,
      );
    },
  );

  it.each([
    "CONFIRMED",
    "OVERRIDDEN",
    "CANCELLED",
    "REMOVED_TEAMS",
    "SIT_OUT",
    "HALF_AVERAGE",
    "ABSENT",
  ])("takes no result on a %s board", (status) => {
    expect(isAwaitingPlayers({ status, directorOverrideResult: null })).toBe(
      false,
    );
  });

  it("takes no result on a board with a director ruling", () => {
    expect(
      isAwaitingPlayers({
        status: "NOT_PLAYED",
        directorOverrideResult: "A60/40",
      }),
    ).toBe(false);
  });
});

describe("isScoringTypeFor", () => {
  it.each(["MP", "XIMP"] as const)("allows %s for pairs only", (scoring) => {
    expect(isScoringTypeFor("PAIRS", scoring)).toBe(true);
    expect(isScoringTypeFor("TEAMS", scoring)).toBe(false);
  });

  it.each(["IMP", "IMP_VP", "BAM", "PAB"] as const)(
    "allows %s for teams only",
    (scoring) => {
      expect(isScoringTypeFor("TEAMS", scoring)).toBe(true);
      expect(isScoringTypeFor("PAIRS", scoring)).toBe(false);
    },
  );
});

describe("defaultScoringTypeFor", () => {
  it("gives matchpoints for pairs, IMPs to VPs for Swiss Teams, IMPs for other teams", () => {
    expect(defaultScoringTypeFor("PAIRS")).toBe("MP");
    expect(defaultScoringTypeFor("PAIRS", "SWISS")).toBe("MP");
    expect(defaultScoringTypeFor("TEAMS", "SWISS")).toBe("IMP_VP");
    expect(defaultScoringTypeFor("TEAMS")).toBe("IMP");
  });
});
