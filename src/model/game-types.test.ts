import { describe, it, expect } from "vitest";
import {
  BoardStatuses,
  defaultScoringTypeFor,
  isAwaitingPlayers,
  isFinalisedBoardStatus,
  isPlayedAtTable,
  isScoringTypeFor,
} from "./game-types";
describe("isFinalisedBoardStatus", () => {
  it("settles exactly the agreed result, the director rulings and absences", () => {
    expect(BoardStatuses.filter(isFinalisedBoardStatus)).toEqual([
      "CONFIRMED",
      "OVERRIDDEN",
      "CANCELLED",
      "REMOVED_TEAMS",
      "ABSENT",
    ]);
  });
  it("leaves a row with no status unsettled", () => {
    expect(isFinalisedBoardStatus(null)).toBe(false);
  });
});
describe("isPlayedAtTable", () => {
  it("excludes exactly a bye and a half average block", () => {
    expect(BoardStatuses.filter((s) => !isPlayedAtTable(s))).toEqual([
      "SIT_OUT",
      "HALF_AVERAGE",
    ]);
  });
  it("counts a row with no status as played", () => {
    expect(isPlayedAtTable(null)).toBe(true);
  });
});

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
