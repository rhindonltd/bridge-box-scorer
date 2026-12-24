import { describe, it, expect, afterEach } from "vitest";
import { eventDateParts } from "./event-date";
import { formatPbnDate } from "./pbn/generate-pbn";

describe("eventDateParts", () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it("reads a stored YYYY-MM-DD date as written", () => {
    expect(eventDateParts("2026-12-24")).toEqual({
      year: "2026",
      month: "12",
      day: "24",
    });
  });

  it("keeps the same day on a box set to a time zone west of the UK", () => {
    // `new Date("2026-12-24")` is midnight UTC, which is 23 December in New
    // York; the stored date must not move.
    process.env.TZ = "America/New_York";
    expect(eventDateParts("2026-12-24")?.day).toBe("24");
    expect(formatPbnDate("2026-12-24")).toBe("2026.12.24");
  });

  it("falls back to the local date for other text Date can parse", () => {
    process.env.TZ = "Europe/London";
    expect(eventDateParts("December 24, 2026 10:00")).toEqual({
      year: "2026",
      month: "12",
      day: "24",
    });
  });

  it("gives null for text that is not a date", () => {
    expect(eventDateParts("whenever")).toBeNull();
  });
});
