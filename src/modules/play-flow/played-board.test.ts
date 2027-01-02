import { describe, it, expect } from "vitest";
import { hasPlayedBoard, type PlayedBoardRow } from "./played-board";

const row = (over: Partial<PlayedBoardRow> = {}): PlayedBoardRow => ({
  ns: "A1",
  ew: "A2",
  confirmedResult: null,
  directorOverrideResult: null,
  ...over,
});

describe("hasPlayedBoard", () => {
  it("is false with no result on the pair's row", () => {
    expect(hasPlayedBoard([row()], "A1")).toBe(false);
    expect(hasPlayedBoard([], "A1")).toBe(false);
  });

  it.each([
    ["a played contract", "3NTN="],
    ["a pass-out", "PO"],
  ])("counts %s for both pairs at the table", (_, result) => {
    const rows = [row({ confirmedResult: result })];
    expect(hasPlayedBoard(rows, "A1")).toBe(true);
    expect(hasPlayedBoard(rows, "A2")).toBe(true);
  });

  it.each([
    ["not played", "NP"],
    ["an artificial adjusted score", "A60/40"],
    ["an average", "AVE+"],
    ["a weighted assigned score", "W80*3NTN=;20*3NTN+1"],
  ])("does not count %s", (_, result) => {
    expect(hasPlayedBoard([row({ confirmedResult: result })], "A1")).toBe(
      false,
    );
    expect(
      hasPlayedBoard([row({ directorOverrideResult: result })], "A1"),
    ).toBe(false);
  });

  it("counts a director correction to a played contract", () => {
    expect(
      hasPlayedBoard([row({ directorOverrideResult: "4SN=" })], "A2"),
    ).toBe(true);
  });

  it("still counts a confirmed result the director then overrode artificially", () => {
    const rows = [
      row({ confirmedResult: "3NTN=", directorOverrideResult: "A50/50" }),
    ];
    expect(hasPlayedBoard(rows, "A1")).toBe(true);
  });

  it("reads only the pair's own row", () => {
    const rows = [row(), row({ ns: "A3", ew: "A4", confirmedResult: "2SE=" })];
    expect(hasPlayedBoard(rows, "A1")).toBe(false);
    expect(hasPlayedBoard(rows, "A4")).toBe(true);
  });
});
