import { describe, it, expect } from "vitest";
import { BoardStatuses, FINALISED_BOARD_STATUSES } from "@/model/game-types";
import type { Absences } from "@/model/absence";
import { isResolvedRow, type ResolutionRow } from "./resolution";

const row = (over: Partial<ResolutionRow> = {}): ResolutionRow => ({
  status: null,
  ruling: null,
  ns: "A1NS",
  ew: "A1EW",
  roundNumber: 1,
  confirmedResult: null,
  directorOverrideResult: null,
  ...over,
});
const none: Absences = new Map();

describe("isResolvedRow", () => {
  it("is unresolved when there is no status, ruling or absence", () => {
    expect(isResolvedRow(row(), none)).toBe(false);
  });

  it.each(BoardStatuses)("status %s resolves only if it finalises", (s) => {
    const finalised = (FINALISED_BOARD_STATUSES as readonly string[]).includes(
      s,
    );
    expect(isResolvedRow(row({ status: s }), none)).toBe(finalised);
  });

  it("is resolved by exactly CONFIRMED, OVERRIDDEN, CANCELLED, REMOVED_TEAMS and ABSENT", () => {
    const resolved = BoardStatuses.filter((s) =>
      isResolvedRow(row({ status: s }), none),
    );
    expect(resolved).toEqual([
      "CONFIRMED",
      "OVERRIDDEN",
      "CANCELLED",
      "REMOVED_TEAMS",
      "ABSENT",
    ]);
  });

  it("is resolved by a match-level ruling", () => {
    expect(isResolvedRow(row({ ruling: "VOID:X" }), none)).toBe(true);
  });

  it("is resolved when a pair on it is absent", () => {
    const absences = new Map([
      ["A1NS", { kind: "EMPTY", round: 0, treatment: "AVERAGE" }],
    ]);
    expect(isResolvedRow(row(), absences as never)).toBe(true);
  });
});
