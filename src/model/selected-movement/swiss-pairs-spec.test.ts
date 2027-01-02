import { describe, it, expect } from "vitest";
import { toggleStationaryPair } from "./swiss-pairs-spec";

describe("toggleStationaryPair", () => {
  it("adds a pair that was not stationary, keeping the list ascending", () => {
    expect(toggleStationaryPair([5, 1], 3)).toEqual([1, 3, 5]);
  });

  it("removes a pair that was stationary", () => {
    expect(toggleStationaryPair([1, 3, 5], 3)).toEqual([1, 5]);
  });

  it("starts from an empty list when none is stored", () => {
    expect(toggleStationaryPair(undefined, 4)).toEqual([4]);
  });

  it("sorts numerically, not as text", () => {
    expect(toggleStationaryPair([10, 2], 9)).toEqual([2, 9, 10]);
  });
});
