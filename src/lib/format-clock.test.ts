import { describe, it, expect } from "vitest";
import { formatClock } from "./format-clock";

describe("formatClock", () => {
  it("pads minutes and seconds to two digits", () => {
    expect(formatClock(125)).toBe("02:05");
  });

  it("shows zero as 00:00", () => {
    expect(formatClock(0)).toBe("00:00");
  });

  it("lets minutes run past 59", () => {
    expect(formatClock(3725)).toBe("62:05");
  });
});
