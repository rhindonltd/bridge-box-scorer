// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createDbHarness, type DbHarness } from "@/db/test/db-int-harness";
import type { Db } from "@/db/games";
import { boardSubmissions } from "@/db/games/tables/submissions";
import { deleteSubmissionsForBoard } from "./delete-submissions";

describe("deleteSubmissionsForBoard", () => {
  let harness: DbHarness;
  let db: Db;
  beforeEach(async () => {
    harness = createDbHarness("games");
    await harness.setup();
    db = (await harness.getDb()) as Db;
  });
  afterEach(() => {
    harness.teardown();
  });

  function submit(table: number, side: "NS" | "EW", boardNumber: number) {
    db.insert(boardSubmissions)
      .values({
        section: "A",
        roundNumber: 1,
        tableNumber: table,
        boardNumber,
        side,
      })
      .run();
  }

  it("drops only the named board's entries at that table", async () => {
    submit(1, "NS", 5);
    submit(1, "EW", 5);
    // Another table playing the same board, and the same table in section B.
    submit(2, "NS", 5);
    db.insert(boardSubmissions)
      .values({
        section: "B",
        roundNumber: 1,
        tableNumber: 1,
        boardNumber: 5,
        side: "NS",
      })
      .run();

    await deleteSubmissionsForBoard(harness.gameId, {
      section: "A",
      roundNumber: 1,
      tableNumber: 1,
      boardNumber: 5,
    });

    const left = db
      .select({
        section: boardSubmissions.section,
        table: boardSubmissions.tableNumber,
      })
      .from(boardSubmissions)
      .all();
    expect(left).toEqual(
      expect.arrayContaining([
        { section: "A", table: 2 },
        { section: "B", table: 1 },
      ]),
    );
    expect(left).toHaveLength(2);
  });

  it("keeps an entry for a different board at the same table", async () => {
    submit(1, "NS", 6);
    await deleteSubmissionsForBoard(harness.gameId, {
      section: "A",
      roundNumber: 1,
      tableNumber: 1,
      boardNumber: 5,
    });
    expect(db.select().from(boardSubmissions).all()).toHaveLength(1);
  });
});
