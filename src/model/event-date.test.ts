import { describe, it, expect } from "vitest";
import { eventDay, localDateOnly } from "./event-date";

describe("localDateOnly", () => {
  it("formats the local date with zero-padded month and day", () => {
    expect(localDateOnly(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("eventDay", () => {
  it("keeps a date-only value as it is", () => {
    expect(eventDay("2026-12-14")).toBe("2026-12-14");
  });

  it("takes the date part of a full ISO timestamp", () => {
    expect(eventDay("2026-12-14T09:30:00.000Z")).toBe("2026-12-14");
  });
});
