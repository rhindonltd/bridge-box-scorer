import { describe, it, expect } from "vitest";
import { clampWeight, weightTotals } from "./weighted-score";

describe("weightTotals", () => {
  it("adds two-decimal weights exactly", () => {
    expect(weightTotals([33.33, 33.33, 33.34])).toEqual({
      total: 100,
      remaining: 0,
    });
  });

  it("reports what is left to reach 100%", () => {
    expect(weightTotals([60])).toEqual({ total: 60, remaining: 40 });
    expect(weightTotals([])).toEqual({ total: 0, remaining: 100 });
  });
});

describe("clampWeight", () => {
  it("rounds to two decimal places", () => {
    expect(clampWeight(33.333, 100)).toBe(33.33);
  });

  it("keeps the weight within 0.01% and what is left", () => {
    expect(clampWeight(0, 50)).toBe(0.01);
    expect(clampWeight(80, 50)).toBe(50);
  });
});
