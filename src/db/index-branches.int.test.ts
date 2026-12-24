// @vitest-environment node
import { describe, it, expect, afterEach, vi } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

/**
 * Branch coverage for the singleton db index modules (`game-index`,
 * `movements`, `players`, `system`) and the per-game `games` index module.
 *
 * These modules cache a module-level `dbInstance` and read their data
 * directory from an env var, creating it when missing. The other int tests
 * always run against a harness-provisioned (already-existing) directory, so
 * the "directory missing -> mkdir" branch and the cached-instance branch stay
 * uncovered. This file exercises them directly by pointing the env var at a
 * not-yet-created directory and calling `getDb()` twice.
 */

const created: string[] = [];

function freshDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  created.push(dir);
  return dir;
}

afterEach(() => {
  vi.resetModules();
});

afterEach(() => {
  for (const dir of created.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  }
});

describe.each([
  { name: "game-index", importIndex: () => import("@/db/game-index") },
  {
    name: "movements",
    importIndex: () => import("@/modules/movement-catalog/storage/db"),
  },
  { name: "players", importIndex: () => import("@/db/players") },
  { name: "system", importIndex: () => import("@/db/system") },
])("$name index module", ({ name, importIndex }) => {
  it("creates the data dir when missing and caches the instance", async () => {
    // Point at a directory that does NOT exist yet so the mkdir branch runs.
    const parent = freshDir(`bbs-idx-${name}-`);
    const dataDir = path.join(parent, "nested-data");
    expect(fs.existsSync(dataDir)).toBe(false);

    process.env.DATABASE_URL = dataDir;
    vi.resetModules();

    const mod = await importIndex();
    const first = await mod.getDb();
    expect(first).toBeTruthy();
    // mkdir branch was taken: the directory now exists.
    expect(fs.existsSync(dataDir)).toBe(true);

    // Second call returns the cached instance (cache-hit branch).
    const second = await mod.getDb();
    expect(second).toBe(first);
    // Once the shared connection is closed (e.g. by graceful shutdown in the
    // other bundle), the next call opens a fresh one instead.
    first.$client.close();
    const third = await mod.getDb();
    expect(third).not.toBe(first);
    expect(third.$client.open).toBe(true);
  });
});

describe.each([
  { name: "game-index", importIndex: () => import("@/db/game-index") },
  {
    name: "movements",
    importIndex: () => import("@/modules/movement-catalog/storage/db"),
  },
  { name: "players", importIndex: () => import("@/db/players") },
  { name: "system", importIndex: () => import("@/db/system") },
])("$name index module (default data dir fallback)", ({ importIndex }) => {
  it("falls back to the built-in data dir when DATABASE_URL is unset", async () => {
    // Exercise the `?? "<default>"` branch. The default path is a real
    // production location we must not touch, so stub the filesystem + sqlite
    // driver so nothing is created on disk.
    delete process.env.DATABASE_URL;
    vi.resetModules();

    vi.doMock("fs", () => ({
      default: { existsSync: () => true, mkdirSync: () => undefined },
      existsSync: () => true,
      mkdirSync: () => undefined,
    }));
    vi.doMock("better-sqlite3", () => ({
      default: class FakeDatabase {
        pragma() {}
        close() {}
      },
    }));

    const mod = await importIndex();
    const db = await mod.getDb();
    expect(db).toBeTruthy();

    vi.doUnmock("fs");
    vi.doUnmock("better-sqlite3");
  });
});

describe("games index module", () => {
  async function buildMigratedGameDb(dir: string, gameId: string) {
    const Database = (await import("better-sqlite3")).default;
    const { drizzle } = await import("drizzle-orm/better-sqlite3");
    const { migrate } = await import("drizzle-orm/better-sqlite3/migrator");
    const schema = await import("@/db/games/schema");
    const db = drizzle(new Database(path.join(dir, `${gameId}.db`)), {
      schema,
    });
    migrate(db, { migrationsFolder: "./drizzle/games" });
  }

  it("createDb opens a per-game db and getDb caches / returns null when missing", async () => {
    const dir = freshDir("bbs-idx-games-");
    process.env.DATABASE_GAMES_URL = dir;
    vi.resetModules();

    const gameId = `game-${Math.random().toString(16).slice(2)}`;
    await buildMigratedGameDb(dir, gameId);

    const games = await import("@/db/games");

    // getDb for an existing (on-disk) db opens and caches it.
    const opened = await games.getDb(gameId);
    expect(opened).toBeTruthy();
    // Second getDb hits the in-memory cache (dbInstances.has branch).
    expect(await games.getDb(gameId)).toBe(opened);

    // getDb for a gameId with no db file on disk returns null.
    expect(await games.getDb("does-not-exist")).toBeNull();

    // createDb builds and caches a brand-new instance for a new gameId.
    const newGameId = `game-${Math.random().toString(16).slice(2)}`;
    const createdDb = await games.createDb(newGameId);
    expect(createdDb).toBeTruthy();
    // The created instance is now cached, so getDb returns the same object.
    expect(await games.getDb(newGameId)).toBe(createdDb);
  });

  it("closeDb closes and forgets a cached connection, and ignores unknown or already-closed ones", async () => {
    const dir = freshDir("bbs-idx-games-close-");
    process.env.DATABASE_GAMES_URL = dir;
    vi.resetModules();

    const gameId = `game-${Math.random().toString(16).slice(2)}`;
    await buildMigratedGameDb(dir, gameId);
    const games = await import("@/db/games");

    const opened = (await games.getDb(gameId))!;
    // Write something so there is a WAL to fold back in.
    opened.$client.exec(
      "create table t (x integer); insert into t values (1);",
    );
    games.closeDb(gameId);
    expect(opened.$client.open).toBe(false);
    // The WAL was checkpointed into the main file before closing.
    expect(fs.existsSync(path.join(dir, `${gameId}.db-wal`))).toBe(false);

    // A fresh getDb opens a new connection rather than the closed one.
    const reopened = await games.getDb(gameId);
    expect(reopened).not.toBe(opened);

    // Unknown game: nothing to do.
    expect(() => games.closeDb("never-opened")).not.toThrow();

    // A connection closed elsewhere: the checkpoint throws and is swallowed.
    reopened!.$client.close();
    expect(() => games.closeDb(gameId)).not.toThrow();
  });

  it("shares one connection between two copies of the module, so Delete Game reaches both", async () => {
    // The custom server and the Next.js routes each load their own copy of
    // `@/db/games`; `vi.resetModules` gives this test a second copy.
    const dir = freshDir("bbs-idx-games-shared-");
    process.env.DATABASE_GAMES_URL = dir;
    vi.resetModules();
    const gameId = `game-${Math.random().toString(16).slice(2)}`;
    await buildMigratedGameDb(dir, gameId);
    const server = await import("@/db/games");
    vi.resetModules();
    const routes = await import("@/db/games");
    expect(routes).not.toBe(server);

    const fromServer = (await server.getDb(gameId))!;
    const fromRoutes = (await routes.getDb(gameId))!;
    expect(fromRoutes.$client).toBe(fromServer.$client);

    // A route deletes the game: it closes the connection and removes the file.
    routes.closeDb(gameId);
    fs.unlinkSync(path.join(dir, `${gameId}.db`));
    expect(fromServer.$client.open).toBe(false);
    // The server's copy no longer hands out its cached wrapper.
    expect(await server.getDb(gameId)).toBeNull();
  });

  it("never reaches outside the games folder for a crafted id", async () => {
    const parent = freshDir("bbs-idx-games-traversal-");
    const dir = path.join(parent, "games");
    fs.mkdirSync(dir);
    process.env.DATABASE_GAMES_URL = dir;
    // A real database one level up, as `data/system.db` is above `data/games`.
    await buildMigratedGameDb(parent, "outside");
    vi.resetModules();
    const games = await import("@/db/games");
    const { removeGameDb } = await import("@/db/games/actions/remove-game-db");

    expect(await games.getDb("../outside")).toBeNull();
    await expect(games.createDb("../outside")).rejects.toThrow(
      "Not a valid game id",
    );
    expect(() => games.closeDb("../outside")).not.toThrow();
    removeGameDb("../outside");
    expect(fs.existsSync(path.join(parent, "outside.db"))).toBe(true);
  });

  it("createDb creates the games data dir when it does not exist yet", async () => {
    // On a fresh appliance the nested games dir (e.g. /home/bridgebox/data/games)
    // may not exist. createDb must create it before opening, otherwise
    // better-sqlite3 throws "unable to open database file".
    const parent = freshDir("bbs-idx-games-mkdir-");
    const dataDir = path.join(parent, "nested-games");
    expect(fs.existsSync(dataDir)).toBe(false);

    process.env.DATABASE_GAMES_URL = dataDir;
    vi.resetModules();

    const games = await import("@/db/games");
    const newGameId = `game-${Math.random().toString(16).slice(2)}`;
    const createdDb = await games.createDb(newGameId);
    expect(createdDb).toBeTruthy();
    // mkdir branch was taken: the nested dir and the .db file now exist.
    expect(fs.existsSync(dataDir)).toBe(true);
    expect(fs.existsSync(path.join(dataDir, `${newGameId}.db`))).toBe(true);
  });

  it("getDb falls back to the built-in games dir when the env var is unset", async () => {
    // With no env var and no db file at the default location, getDb takes the
    // `?? "<default>"` branch and returns null (file does not exist).
    delete process.env.DATABASE_GAMES_URL;
    vi.resetModules();

    const games = await import("@/db/games");
    expect(await games.getDb("game-no-such-file")).toBeNull();
  });

  it("createDb falls back to the built-in games dir when the env var is unset", async () => {
    // Exercise createDb's `?? "<default>"` branch. The default is a real
    // production path, so stub the filesystem + sqlite driver so nothing is
    // created or opened on disk.
    delete process.env.DATABASE_GAMES_URL;
    vi.resetModules();

    vi.doMock("fs", () => ({
      default: { existsSync: () => true, mkdirSync: () => undefined },
      existsSync: () => true,
      mkdirSync: () => undefined,
    }));
    vi.doMock("better-sqlite3", () => ({
      default: class FakeDatabase {
        pragma() {}
        close() {}
      },
    }));

    const games = await import("@/db/games");
    const db = await games.createDb("game-fallback");
    expect(db).toBeTruthy();

    vi.doUnmock("fs");
    vi.doUnmock("better-sqlite3");
  });
});
