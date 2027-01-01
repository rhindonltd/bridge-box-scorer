import { describe, it, expect, vi } from "vitest";
import { resolveMatchIds } from "./insert-section-drafts";

describe("resolveMatchIds", () => {
  const matchDraft = { tempKey: "m1", section: "A", roundNumber: 1 };
  const boardDraft = { matchTempKey: "m1", boardNumber: 1 };
  it("swaps each board's temp match key for the inserted match id", () => {
    const insertMatch = vi.fn(() => 42);
    const rows = resolveMatchIds(
      [matchDraft] as never,
      [boardDraft] as never,
      insertMatch,
    );
    expect(rows).toEqual([{ boardNumber: 1, matchId: 42 }]);
    expect(insertMatch).toHaveBeenCalledWith({ section: "A", roundNumber: 1 });
  });
  it("throws for a board whose match was never inserted", () => {
    expect(() =>
      resolveMatchIds(
        [matchDraft] as never,
        [{ ...boardDraft, matchTempKey: "other" }] as never,
        () => 1,
      ),
    ).toThrow("No match row for board key other");
  });
});
