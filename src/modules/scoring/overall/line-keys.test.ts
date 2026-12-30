import { describe, it, expect } from "vitest";
import {
  overallLineId,
  overallLineRankValue,
  type UnrankedOverallLine,
} from "./line-keys";

const line = (fields: object) => fields as UnrankedOverallLine;

describe("overallLineId", () => {
  it("uses pairId for a pair line", () => {
    expect(overallLineId(line({ pairId: "A1NS", totalMP: 1, maxMP: 2 }))).toBe(
      "A1NS",
    );
  });

  it("uses teamId for a team line", () => {
    expect(overallLineId(line({ teamId: "T3", totalVP: 12 }))).toBe("T3");
  });
});

describe("overallLineRankValue", () => {
  it("ranks matchpoints on percentage", () => {
    expect(overallLineRankValue(line({ totalMP: 3, maxMP: 4 }))).toBe(0.75);
  });

  it("ranks matchpoints with no maximum yet at 50%", () => {
    expect(overallLineRankValue(line({ totalMP: 0, maxMP: 0 }))).toBe(0.5);
  });

  it.each([
    ["crossImps", { crossImps: 2.5 }, 2.5],
    ["totalVP", { totalVP: 31 }, 31],
    ["totalImps", { totalImps: -7 }, -7],
    ["totalWon", { totalWon: 4.5, totalPlayed: 6 }, 4.5],
  ])("ranks %s lines on their own total", (_name, fields, expected) => {
    expect(overallLineRankValue(line(fields))).toBe(expected);
  });
});
