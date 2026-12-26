import { describe, it, expect } from "vitest";
import {
  eventDay,
  isoDateParts,
  isSelectableEventDate,
  localDateOnly,
} from "./event-date";

describe("isoDateParts", () => {
  it("reads the parts of a date-only string", () => {
    expect(isoDateParts("2026-03-07")).toEqual({
      year: "2026",
      month: "03",
      day: "07",
    });
  });

  it("reads the date at the start of a full ISO timestamp", () => {
    expect(isoDateParts("2026-03-07T23:30:00.000Z")).toEqual({
      year: "2026",
      month: "03",
      day: "07",
    });
  });

  it("returns null when the text does not start with a date", () => {
    expect(isoDateParts("7 March 2026")).toBeNull();
  });
});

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

describe("isSelectableEventDate", () => {
  const today = "2026-12-14";

  it("accepts today", () => {
    expect(isSelectableEventDate("2026-12-14", today)).toBe(true);
  });

  it("accepts a later date", () => {
    expect(isSelectableEventDate("2027-01-04", today)).toBe(true);
  });

  it("rejects an earlier date", () => {
    expect(isSelectableEventDate("2026-12-13", today)).toBe(false);
  });

  it("rejects an empty value", () => {
    expect(isSelectableEventDate("", today)).toBe(false);
  });

  it("rejects a value that is not date-only", () => {
    expect(isSelectableEventDate("2026-12-14T09:30:00.000Z", today)).toBe(
      false,
    );
  });

  it("rejects a day that does not exist", () => {
    expect(isSelectableEventDate("2027-02-30", today)).toBe(false);
  });
});
