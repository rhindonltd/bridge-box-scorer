// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createDbHarness, type DbHarness } from "@/db/test/db-int-harness";
import type { Db } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import type { BoardOutcome } from "@/model/score";
import { makeBoard, seedFixtureMatch } from "@/mocks/fixtures/db-rows";
describe("getBoardState", () => {
  let harness: DbHarness;
  let db: Db;
  beforeEach(async () => {
    harness = createDbHarness("games");
    await harness.setup();
    db = (await harness.getDb()) as Db;
    seedFixtureMatch(db);
  });
  afterEach(() => {
    harness.teardown();
  });
  const where = {
    section: "A",
    roundNumber: 1,
    tableNumber: 1,
    boardNumber: 1,
  };
  it("returns the stored status and ruling of the board row", async () => {
    db.insert(boards)
      .values(
        makeBoard({
          status: "OVERRIDDEN",
          directorOverrideResult: "A60/40" as BoardOutcome,
        }),
      )
      .run();
    const { getBoardState } =
      await import("@/db/games/queries/get-board-state");
    expect(await getBoardState(db, where)).toEqual({
      status: "OVERRIDDEN",
      directorOverrideResult: "A60/40",
    });
  });
  it("reports a row with no status", async () => {
    db.insert(boards)
      .values(makeBoard({ status: null }))
      .run();
    const { getBoardState } =
      await import("@/db/games/queries/get-board-state");
    expect(await getBoardState(db, where)).toEqual({
      status: null,
      directorOverrideResult: null,
    });
  });
  it("returns null when there is no such board row", async () => {
    const { getBoardState } =
      await import("@/db/games/queries/get-board-state");
    expect(await getBoardState(db, where)).toBeNull();
  });
});
