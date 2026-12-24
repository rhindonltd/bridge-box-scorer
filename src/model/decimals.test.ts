import { describe, it, expect } from "vitest";
import { formatUpToTwoDecimals, roundToTwoDecimals } from "./decimals";

describe("decimals", () => {
  it("rounds to at most two decimal places", () => {
    expect(roundToTwoDecimals(3.5999999999999996)).toBe(3.6);
    expect(roundToTwoDecimals(5.786666)).toBe(5.79);
    expect(roundToTwoDecimals(5)).toBe(5);
  });

  it("formats whole numbers without decimals and trims trailing zeros", () => {
    expect(formatUpToTwoDecimals(5)).toBe("5");
    expect(formatUpToTwoDecimals(4.8)).toBe("4.8");
    expect(formatUpToTwoDecimals(11.200000000000001)).toBe("11.2");
    expect(formatUpToTwoDecimals(2.5)).toBe("2.5");
  });
});
