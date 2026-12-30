import { describe, it, expect } from "vitest";
import { groupBy } from "./group-by";

describe("groupBy", () => {
  it("groups items by key in first-seen order", () => {
    const groups = groupBy(["b1", "a1", "b2", "a2"], (s) => s[0]);
    expect([...groups.keys()]).toEqual(["b", "a"]);
    expect(groups.get("b")).toEqual(["b1", "b2"]);
    expect(groups.get("a")).toEqual(["a1", "a2"]);
  });

  it("supports non-string keys", () => {
    const groups = groupBy([1, 2, 3, 4], (n) => n % 2 === 0);
    expect(groups.get(true)).toEqual([2, 4]);
  });

  it("returns an empty map for no items", () => {
    expect(groupBy([], (x) => x).size).toBe(0);
  });
});
