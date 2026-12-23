import { describe, it, expect } from "vitest";
import { isAwaitingPlayers } from "./game-types";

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
