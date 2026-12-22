import { describe, it, expect } from "vitest";
import type { RosterEntry } from "@/db/games/queries/find-game-roster";
import type { AbsentPair } from "@/db/games/queries/find-absent-pairs";
import {
  absenceSummary,
  boardCountLabel,
  groupBySection,
  sectionOf,
  seatLabel,
  statusDetail,
} from "./roster-layout";

const entry = (
  seat: string,
  extra: Partial<RosterEntry> = {},
): RosterEntry => ({
  seat,
  pair: `${seat} pair`,
  status: "ACTIVE",
  ...extra,
});

const absence = (extra: Partial<AbsentPair>): AbsentPair => ({
  seat: "A1NS",
  kind: "LATE",
  pair: "A & B",
  round: 3,
  treatment: "AVERAGE",
  missedBoards: 4,
  ...extra,
});

describe("sectionOf", () => {
  it("is the leading letters of a seat", () => {
    expect(sectionOf("A1NS")).toBe("A");
    expect(sectionOf("AB12EW")).toBe("AB");
  });

  it("falls back to the whole string for a seat with no letters", () => {
    expect(sectionOf("12NS")).toBe("12NS");
  });
});

describe("groupBySection", () => {
  it("groups by section and orders seats by table number, NS before EW", () => {
    const groups = groupBySection([
      entry("B1NS"),
      entry("A10NS"),
      entry("A2EW"),
      entry("A2NS"),
      entry("A1EW"),
    ]);
    expect(groups.map((g) => g.section)).toEqual(["A", "B"]);
    expect(groups[0].entries.map((e) => e.seat)).toEqual([
      "A1EW",
      "A2NS",
      "A2EW",
      "A10NS",
    ]);
  });

  it("orders by the movement id once the game has started", () => {
    const groups = groupBySection([
      entry("A1NS", { anchorId: "A4" }),
      entry("A2NS", { anchorId: "A1" }),
    ]);
    expect(groups[0].entries.map((e) => e.seat)).toEqual(["A2NS", "A1NS"]);
  });

  it("puts a seat with an unknown direction after NS and EW", () => {
    const groups = groupBySection([
      entry("A1XY"),
      entry("A1EW"),
      entry("A1NS"),
    ]);
    expect(groups[0].entries.map((e) => e.seat)).toEqual([
      "A1NS",
      "A1EW",
      "A1XY",
    ]);
  });

  it("is empty for an empty roster", () => {
    expect(groupBySection([])).toEqual([]);
  });
});

describe("seatLabel", () => {
  it("drops the section letter, preferring the movement id", () => {
    expect(seatLabel(entry("A1NS"))).toBe("1NS");
    expect(seatLabel(entry("A1NS", { anchorId: "A4" }))).toBe("4");
  });

  it("keeps an id that is all letters", () => {
    expect(seatLabel(entry("PHANTOM"))).toBe("PHANTOM");
  });
});

describe("boardCountLabel", () => {
  it("uses the singular for one board", () => {
    expect(boardCountLabel(1)).toBe("1 board");
    expect(boardCountLabel(3)).toBe("3 boards");
  });
});

describe("absenceSummary", () => {
  it("describes each kind of absence", () => {
    expect(absenceSummary(absence({ kind: "LATE" }))).toBe(
      "Arrived in round 3 — 4 boards missed",
    );
    expect(
      absenceSummary(absence({ kind: "WITHDRAWN", missedBoards: 1 })),
    ).toBe("Withdrew in round 3 — 1 board not played");
    expect(absenceSummary(absence({ kind: "EMPTY", round: null }))).toBe(
      "Not arrived yet — 4 boards unplayed",
    );
  });
});

describe("statusDetail", () => {
  it("summarises an absence, except in Swiss Pairs", () => {
    const late = entry("A1NS", { status: "LATE", absence: absence({}) });
    expect(statusDetail(late, false)).toBe(
      "Arrived in round 3 — 4 boards missed",
    );
    expect(statusDetail(late, true)).toBeNull();
  });

  it("explains a substituted or unranked pair", () => {
    expect(statusDetail(entry("A1NS", { status: "SUBSTITUTED" }), false)).toBe(
      "A pair took over part-way through",
    );
    expect(
      statusDetail(entry("A1NS", { status: "WITHOUT_STANDING" }), false),
    ).toBe("Plays but is not ranked");
  });

  it("says nothing for an active pair", () => {
    expect(statusDetail(entry("A1NS"), false)).toBeNull();
  });
});
