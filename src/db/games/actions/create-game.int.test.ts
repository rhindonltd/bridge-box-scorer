// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The real migrator, which one test makes fail part-way.
vi.mock("drizzle-orm/better-sqlite3/migrator", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("drizzle-orm/better-sqlite3/migrator")
    >();
  return { migrate: vi.fn(real.migrate) };
});

import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { createGameDb } from "./create-game";
import { closeDb, getDb } from "@/db/games";

describe("createGameDb", () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "bbs-create-game-"));
    process.env.DATABASE_GAMES_URL = dir;
  });
  afterEach(() => {
    for (const gameId of ["g1", "g2", "g3"]) closeDb(gameId);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("makes a migrated database with section A", async () => {
    await createGameDb("g1", 3);
    const db = (await getDb("g1"))!;
    expect(
      db.$client.prepare("select section, tables from sections").all(),
    ).toEqual([{ section: "A", tables: 3 }]);
  });

  it("removes its half-made file when migrating fails", async () => {
    vi.mocked(migrate).mockImplementationOnce(() => {
      throw new Error("bad migration");
    });
    await expect(createGameDb("g2")).rejects.toThrow("bad migration");
    expect(fs.readdirSync(dir)).toEqual([]);
    expect(await getDb("g2")).toBeNull();
  });

  it("refuses a database that already exists and leaves it alone", async () => {
    await createGameDb("g3");
    await expect(createGameDb("g3")).rejects.toThrow("Database already exists");
    expect(fs.existsSync(path.join(dir, "g3.db"))).toBe(true);
  });
});
