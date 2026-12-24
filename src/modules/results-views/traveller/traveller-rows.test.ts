import { describe, it, expect } from "vitest";
import type { BoardOutcome } from "@/model/score";
import type { PairLine } from "@/modules/scoring/traveller/pair/common";
import { scoreMP } from "@/modules/scoring/traveller/pair/mp";
import { scoreIMP } from "@/modules/scoring/traveller/pair/imp";
import { scoreXIMP } from "@/modules/scoring/traveller/pair/x-imp";
import type { ScoreCell } from "@/modules/results-views/table/score-table";
import { nsScoreCell, travellerRows } from "./traveller-rows";
import { mpTravellerViews } from "./mp";
import { impTravellerViews } from "./imp";
import { ximpTravellerViews } from "./x-imp";

const line = (outcome: string, nsId: string, ewId: string): PairLine => ({
  outcome: outcome as BoardOutcome,
  nsId,
  ewId,
});

/**
 * Board 1 at five tables: two played results, a director's adjusted score, a
 * weighted score, and a table still to play.
 */
const board: PairLine[] = [
  line("2NTN=", "2", "7"), // 120
  line("A60/40", "3", "8"),
  line("3NTN=", "1", "6"), // 400
  line("W50*3NTN=;50*2NTN=", "4", "9"),
  line("NP", "5", "10"),
];

/** A cell's shown value, for comparing rows compactly. */
function shown(cell: ScoreCell): unknown {
  switch (cell.kind) {
    case "number":
      return cell.value;
    case "contract":
      return cell.outcome;
    default:
      return "value" in cell ? cell.value : cell.kind;
  }
}

describe("travellerRows", () => {
  const row = (
    id: string,
    score: number | null,
    outcome: string,
    ns: number,
  ) => ({
    id,
    score,
    outcome: outcome as BoardOutcome,
    ns,
  });

  it("orders lines by the NS figure, putting an assigned line where its award falls, and drops unplayed ones", () => {
    const rows = travellerRows(
      [
        row("b", 120, "2NTN=", 1),
        row("adj", null, "A60/40", 4.8),
        row("a", 400, "3NTN=", 8),
        row("unplayed", null, "NP", 0),
        row("wtd", null, "W100*3NTN=", 6),
        row("c", 50, "4SN-1", 0),
      ],
      (r) => r.ns,
    );
    expect(rows.map((r) => r.id)).toEqual(["a", "wtd", "adj", "b", "c"]);
  });

  it("breaks a tie on the figure by raw score, with an assigned line after a played one", () => {
    const rows = travellerRows(
      [
        row("adj2", null, "A50/50", 4),
        row("low", 100, "1NTN+1", 4),
        row("adj", null, "A50/50", 4),
        row("high", 140, "2SN=", 4),
      ],
      (r) => r.ns,
    );
    expect(rows.map((r) => r.id)).toEqual(["high", "low", "adj2", "adj"]);
  });

  it("shows a blank NS Score for an assigned line", () => {
    expect(nsScoreCell(null)).toEqual({ kind: "text", value: "" });
    expect(nsScoreCell(400)).toEqual({ kind: "number", value: 400 });
  });
});

describe("traveller views with assigned lines", () => {
  it("orders the % traveller by NS %, with the adjusted line where its award falls", () => {
    const scored = scoreMP(1, board);
    const table = mpTravellerViews[0].toTable(scored);
    const rows = table.rows.map((r) => r.cells.map(shown));
    // Top 6: 400 = 6, the 60% award = 3.6, the weighted line = 3.33, 120 = 2.
    // The table still to play is not listed.
    expect(rows.map((r) => r.slice(0, 4))).toEqual([
      ["1", "6", "3NTN=", 400],
      ["3", "8", "A60/40", ""],
      ["4", "9", "W50*3NTN=;50*2NTN=", ""],
      ["2", "7", "2NTN=", 120],
    ]);
    // The adjusted line shows exactly the 60% / 40% it was given.
    expect(rows[1][4]).toBeCloseTo(60);
    expect(rows[1][5]).toBeCloseTo(40);
  });

  it("shows them on the MP traveller with the matchpoints they were given", () => {
    const scored = scoreMP(1, board);
    const table = mpTravellerViews[1].toTable(scored);
    const adjusted = table.rows[1].cells.map(shown);
    // 60% of a top of 6.
    expect(adjusted[4]).toBe(3.6);
    expect(adjusted[5]).toBe(2.4);
  });

  it("orders the IMP traveller by NS IMPs, a played line before an assigned one it ties with", () => {
    const table = impTravellerViews[0].toTable(scoreIMP(1, board));
    // 400 = +9, weighted = +6, 120 = +3, the adjusted award = +3.
    expect(table.rows.map((r) => shown(r.cells[2]))).toEqual([
      "3NTN=",
      "W50*3NTN=;50*2NTN=",
      "2NTN=",
      "A60/40",
    ]);
  });

  it("orders the X-IMP traveller by NS cross-IMPs", () => {
    const table = ximpTravellerViews[0].toTable(scoreXIMP(1, board));
    // 400 = +7, the adjusted award = +3, weighted = 0, 120 = -7.
    expect(table.rows.map((r) => shown(r.cells[2]))).toEqual([
      "3NTN=",
      "A60/40",
      "W50*3NTN=;50*2NTN=",
      "2NTN=",
    ]);
  });
});
