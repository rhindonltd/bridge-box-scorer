// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createDbHarness, type DbHarness } from "@/db/test/db-int-harness";

/**
 * Integration coverage for `refreshCatalog` against a real migrated
 * movements.db: it seeds the full catalogue from the movement files, keeps
 * every movement's id across refreshes (sections save the id), and runs in
 * one transaction.
 */
describe("refreshCatalog", () => {
  let harness: DbHarness;

  beforeEach(async () => {
    harness = createDbHarness("movements");
    await harness.setup();
  });
  afterEach(() => {
    vi.doUnmock("@/modules/movement-catalog/shared");
    harness.teardown();
  });

  async function load() {
    const { refreshCatalog } = await import("./refresh-movements");
    const { getDb } = await import("@/modules/movement-catalog/storage/db");
    const schema = await import("@/modules/movement-catalog/storage/db/schema");
    const db = await getDb();
    const specs = () => ({
      pairs: db
        .select({
          id: schema.pairmovementspec.id,
          name: schema.pairmovementspec.name,
        })
        .from(schema.pairmovementspec)
        .orderBy(schema.pairmovementspec.id)
        .all(),
      teams: db
        .select({
          id: schema.teammovementspec.id,
          name: schema.teammovementspec.name,
        })
        .from(schema.teammovementspec)
        .orderBy(schema.teammovementspec.id)
        .all(),
    });
    const counts = async () => ({
      pairTables: await db.$count(schema.pairmovementtablespec),
      pairRounds: await db.$count(schema.pairmovementroundspec),
      teamTables: await db.$count(schema.teammovementtablespec),
      teamRounds: await db.$count(schema.teammovementroundspec),
    });
    return { refreshCatalog, db, schema, specs, counts };
  }

  it("seeds every movement from the files and returns the counts", async () => {
    const { refreshCatalog, specs, counts } = await load();
    const result = await refreshCatalog();

    expect(result.pairs).toBeGreaterThan(0);
    expect(result.teams).toBeGreaterThan(0);
    expect(specs().pairs).toHaveLength(result.pairs);
    expect(specs().teams).toHaveLength(result.teams);
    const c = await counts();
    expect(c.pairTables).toBeGreaterThan(0);
    expect(c.pairRounds).toBeGreaterThan(0);
    expect(c.teamTables).toBeGreaterThan(0);
    expect(c.teamRounds).toBeGreaterThan(0);
  });

  it("keeps every movement's id, and the row counts, when run again", async () => {
    const { refreshCatalog, specs, counts } = await load();
    await refreshCatalog();
    const before = specs();
    const countsBefore = await counts();

    await refreshCatalog();

    expect(specs()).toEqual(before);
    expect(await counts()).toEqual(countsBefore);
  });

  it("still finds a saved movement by its id after a refresh", async () => {
    const { refreshCatalog, specs } = await load();
    await refreshCatalog();
    const { getPairMovementSpecById } =
      await import("../queries/get-movement-spec");
    const saved = specs().pairs[10];

    await refreshCatalog();

    const found = await getPairMovementSpecById(saved.id);
    expect(found?.name).toBe(saved.name);
  });

  it("keeps both copies of a movement the teams library lists twice", async () => {
    const { refreshCatalog, specs } = await load();
    await refreshCatalog();
    const twice = (list: { id: number; name: string }[]) =>
      list.filter((m) => m.name === "Double 16 Table AW (Teams 1-32)");
    const before = twice(specs().teams);
    expect(before).toHaveLength(2);

    await refreshCatalog();

    expect(twice(specs().teams)).toEqual(before);
  });

  it("deletes a movement no longer in the files and re-adds a missing one", async () => {
    const { refreshCatalog, db, schema, specs } = await load();
    await refreshCatalog();
    const { eq } = await import("drizzle-orm");
    const before = specs();
    const dropped = before.pairs[0];

    // A stale movement the files no longer contain, and a file movement that
    // went missing from the database.
    const stale = db
      .insert(schema.pairmovementspec)
      .values({
        name: "Retired movement",
        type: "1",
        tables: 3,
        boards: 6,
        boardsPerRound: 2,
        rounds: 3,
      })
      .returning({ id: schema.pairmovementspec.id })
      .get();
    const tableIds = db
      .select({ id: schema.pairmovementtablespec.id })
      .from(schema.pairmovementtablespec)
      .where(eq(schema.pairmovementtablespec.movementId, dropped.id))
      .all()
      .map((t) => t.id);
    for (const tableId of tableIds) {
      db.delete(schema.pairmovementroundspec)
        .where(eq(schema.pairmovementroundspec.tableId, tableId))
        .run();
    }
    db.delete(schema.pairmovementtablespec)
      .where(eq(schema.pairmovementtablespec.movementId, dropped.id))
      .run();
    db.delete(schema.pairmovementspec)
      .where(eq(schema.pairmovementspec.id, dropped.id))
      .run();

    await refreshCatalog();

    const after = specs().pairs;
    expect(after.find((m) => m.id === stale.id)).toBeUndefined();
    // The missing movement is back, under a new id.
    const beforeIds = new Set(before.pairs.map((m) => m.id));
    const readded = after.filter((m) => !beforeIds.has(m.id));
    expect(readded).toEqual([{ id: expect.any(Number), name: dropped.name }]);
    expect(readded[0].id).not.toBe(dropped.id);
    // Every other movement kept its id.
    expect(after.filter((m) => beforeIds.has(m.id))).toEqual(
      before.pairs.filter((m) => m.id !== dropped.id),
    );
  });

  it("stores no missing pair when a movement does not give one", async () => {
    vi.resetModules();
    vi.doMock(
      "@/modules/movement-catalog/storage/pairs-movements",
      async (importOriginal) => {
        const actual =
          await importOriginal<
            typeof import("@/modules/movement-catalog/storage/pairs-movements")
          >();
        return {
          ...actual,
          generatePairsMovements: () =>
            actual
              .generatePairsMovements()
              .slice(0, 1)
              .map((m) => ({ ...m, missingParticipant: undefined })),
        };
      },
    );
    const { refreshCatalog, db, schema } = await load();

    await refreshCatalog();

    const rows = db
      .select({ missingPair: schema.pairmovementspec.missingPair })
      .from(schema.pairmovementspec)
      .all();
    expect(rows).toEqual([{ missingPair: null }]);
    vi.doUnmock("@/modules/movement-catalog/storage/pairs-movements");
  });

  it("leaves the previous catalogue untouched when the refresh fails part-way", async () => {
    const first = await load();
    await first.refreshCatalog();
    const before = first.specs();
    const countsBefore = await first.counts();

    // Fail after some rows have been written inside the transaction.
    vi.resetModules();
    vi.doMock("@/modules/movement-catalog/shared", async (importOriginal) => {
      const actual =
        await importOriginal<
          typeof import("@/modules/movement-catalog/shared")
        >();
      let calls = 0;
      return {
        ...actual,
        boardSetFor: (...args: Parameters<typeof actual.boardSetFor>) => {
          if (++calls > 500) throw new Error("disk full");
          return actual.boardSetFor(...args);
        },
      };
    });
    const failing = await load();
    await expect(failing.refreshCatalog()).rejects.toThrow("disk full");

    expect(failing.specs()).toEqual(before);
    expect(await failing.counts()).toEqual(countsBefore);
  });
});
