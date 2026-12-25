// @vitest-environment node
import fs from "node:fs";
import Database from "better-sqlite3";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createDbHarness, type DbHarness } from "@/db/test/db-int-harness";
/**
 * A game database made by an earlier release is brought up to the current
 * schema when it is opened, so a software update that adds a migration does
 * not leave existing games on the old schema.
 */
describe("games db: migration on open", () => {
  let harness: DbHarness;
  beforeEach(async () => {
    harness = createDbHarness("games");
    await harness.setup();
  });
  afterEach(() => {
    harness.teardown();
  });
  function tableNames(db: { $client: Database.Database }): string[] {
    return db.$client
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => (row as { name: string }).name);
  }
  it("applies the migrations a game database has not had yet", async () => {
    // A game file with no migrations applied at all stands in for one created
    // before the latest migration existed.
    fs.rmSync(harness.dbFilePath());
    new Database(harness.dbFilePath()).close();
    const { getDb } = await import("@/db/games");
    const db = await getDb(harness.gameId);
    expect(tableNames(db!)).toContain("sections");
  });
  it("leaves the data of an up-to-date game database alone", async () => {
    const { getDb, closeDb } = await import("@/db/games");
    const { sections } = await import("@/db/games/tables/sections");
    const first = await getDb(harness.gameId);
    first!
      .insert(sections)
      .values({
        section: "A",
        label: "A",
        tables: 7,
        selectedMovement: null,
        ordinal: 0,
      })
      .run();
    closeDb(harness.gameId);
    const reopened = await getDb(harness.gameId);
    expect(reopened!.select().from(sections).all()).toEqual([
      expect.objectContaining({ section: "A", tables: 7 }),
    ]);
  });
});
