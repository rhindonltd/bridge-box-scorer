/**
 * SPIKE (Task 1): can `SELECT total_changes()` on the shared connection serve
 * as the "has this game's data changed?" signal for a results cache?
 *
 * The rule a cache key must meet: a FALSE invalidation (recompute when nothing
 * changed) is acceptable, a STALE hit (serve old data after a change) is not.
 *
 * Each test pins down one fact about SQLite / better-sqlite3 / `openDatabase`
 * that the verdict rests on. Nothing here is production code. If the counter is
 * adopted in a later task, promote the useful tests next to the code that uses
 * it; if an explicit revision is used instead, delete this file.
 *
 * What the tests show (the verdict is in the Task 1 report):
 *  - Every INSERT, UPDATE and DELETE that changes a row adds to the counter,
 *    including trigger and foreign-key-action changes. Reads, DDL, ignored
 *    inserts and no-match updates do not.
 *  - A rollback does not lower it (a false invalidation at worst).
 *  - Both app bundles get the SAME connection object, so a write from either
 *    bundle moves the counter the other reads.
 *  - The counter is per connection and restarts from zero on a new connection,
 *    so a key of "counter" alone could repeat after Delete Game / reopen and
 *    serve stale data. The key must include the connection's identity.
 *  - A write through a DIFFERENT connection to the same file does not move this
 *    connection's counter, but `PRAGMA data_version` does move. So the safe key
 *    is (connection identity, total_changes, data_version).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let dir = "";
let file = "";

type OpenDb = typeof import("@/db/open-database");

/** A fresh copy of `open-database`, as a separate bundle would load it. */
async function loadBundle(): Promise<OpenDb> {
  vi.resetModules();
  return import("@/db/open-database");
}

const counter = (db: Database.Database): number =>
  (db.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
const dataVersion = (db: Database.Database): number =>
  db.pragma("data_version", { simple: true }) as number;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "bbs-total-changes-"));
  file = path.join(dir, "game.db");
});

afterEach(async () => {
  const { closeAllDatabases } = await loadBundle();
  closeAllDatabases();
  fs.rmSync(dir, { recursive: true, force: true });
});

function createSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE parent (id INTEGER PRIMARY KEY, v TEXT);
    CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER
      REFERENCES parent(id) ON DELETE CASCADE);
    CREATE TABLE audit (id INTEGER PRIMARY KEY, note TEXT);
  `);
}

describe("what moves total_changes()", () => {
  it("counts row writes but not reads, DDL, ignored inserts or no-match updates", async () => {
    const { openDatabase } = await loadBundle();
    const db = openDatabase(file);
    createSchema(db);
    const start = counter(db);

    db.prepare("SELECT 1").get();
    db.prepare("SELECT * FROM parent").all();
    db.pragma("wal_checkpoint(TRUNCATE)");
    db.exec("CREATE TABLE later (id INTEGER)");
    db.prepare("UPDATE parent SET v = 'x' WHERE id = 999").run();
    expect(counter(db)).toBe(start);

    db.prepare("INSERT INTO parent (id, v) VALUES (1, 'a')").run();
    expect(counter(db)).toBe(start + 1);

    // A write that changes nothing still counts: a false invalidation only.
    db.prepare("UPDATE parent SET v = 'a' WHERE id = 1").run();
    expect(counter(db)).toBe(start + 2);

    db.prepare("INSERT OR REPLACE INTO parent (id, v) VALUES (1, 'b')").run();
    expect(counter(db)).toBeGreaterThan(start + 2);

    const beforeIgnored = counter(db);
    db.prepare("INSERT OR IGNORE INTO parent (id, v) VALUES (1, 'c')").run();
    expect(counter(db)).toBe(beforeIgnored);
    expect(db.prepare("SELECT v FROM parent WHERE id = 1").get()).toEqual({
      v: "b",
    });

    const beforeDelete = counter(db);
    db.prepare("DELETE FROM parent").run();
    expect(counter(db)).toBe(beforeDelete + 1);
  });

  it("counts every row of an unqualified DELETE (no truncate shortcut)", async () => {
    const { openDatabase } = await loadBundle();
    const db = openDatabase(file);
    createSchema(db);
    for (let i = 1; i <= 5; i++) {
      db.prepare("INSERT INTO parent (id) VALUES (?)").run(i);
    }
    const before = counter(db);
    db.exec("DELETE FROM parent");
    expect(counter(db)).toBe(before + 5);
  });

  it("counts rows changed by triggers", async () => {
    const { openDatabase } = await loadBundle();
    const db = openDatabase(file);
    createSchema(db);
    db.exec(`
      CREATE TRIGGER parent_audit AFTER INSERT ON parent
      BEGIN INSERT INTO audit (note) VALUES ('inserted'); END;
    `);
    const before = counter(db);
    db.prepare("INSERT INTO parent (id) VALUES (1)").run();
    expect(counter(db)).toBe(before + 2);
  });

  it("counts foreign-key cascades", async () => {
    const { openDatabase } = await loadBundle();
    const db = openDatabase(file);
    db.pragma("foreign_keys = ON");
    createSchema(db);
    db.prepare("INSERT INTO parent (id) VALUES (1)").run();
    db.prepare("INSERT INTO child (id, parent_id) VALUES (1, 1)").run();
    db.prepare("INSERT INTO child (id, parent_id) VALUES (2, 1)").run();
    const before = counter(db);
    db.prepare("DELETE FROM parent WHERE id = 1").run();
    expect(counter(db)).toBe(before + 3);
  });

  it("does not lower the counter on rollback (a false invalidation, never stale)", async () => {
    const { openDatabase } = await loadBundle();
    const db = openDatabase(file);
    createSchema(db);
    const before = counter(db);

    const failing = db.transaction(() => {
      db.prepare("INSERT INTO parent (id) VALUES (1)").run();
      db.prepare("INSERT INTO parent (id) VALUES (2)").run();
      throw new Error("boom");
    });
    expect(() => failing()).toThrow("boom");

    expect(db.prepare("SELECT COUNT(*) AS n FROM parent").get()).toEqual({
      n: 0,
    });
    // Nothing was committed, yet the counter moved: the cache recomputes once
    // for no reason, which is the acceptable direction of error.
    expect(counter(db)).toBeGreaterThanOrEqual(before);
  });

  it("does not lower the counter when a savepoint is rolled back", async () => {
    const { openDatabase } = await loadBundle();
    const db = openDatabase(file);
    createSchema(db);
    db.exec("BEGIN; INSERT INTO parent (id) VALUES (1); SAVEPOINT s;");
    db.exec("INSERT INTO parent (id) VALUES (2);");
    const inside = counter(db);
    db.exec("ROLLBACK TO s; COMMIT;");
    expect(counter(db)).toBeGreaterThanOrEqual(inside);
    expect(db.prepare("SELECT COUNT(*) AS n FROM parent").get()).toEqual({
      n: 1,
    });
  });

  it("moves only when the transaction's changes are made, and a committed change is visible at once", async () => {
    const { openDatabase } = await loadBundle();
    const db = openDatabase(file);
    createSchema(db);
    const before = counter(db);
    db.transaction(() => {
      db.prepare("INSERT INTO parent (id) VALUES (1)").run();
    })();
    expect(counter(db)).toBe(before + 1);
  });
});

describe("the two app bundles", () => {
  it("get the same connection object, so either bundle's write moves the counter the other reads", async () => {
    const routes = await loadBundle();
    const fromRoutes = routes.openDatabase(file);
    createSchema(fromRoutes);

    // A second, separate copy of the module, as the custom-server bundle has.
    const socket = await loadBundle();
    expect(socket).not.toBe(routes);
    const fromSocket = socket.openDatabase(file);

    expect(fromSocket).toBe(fromRoutes);

    const before = counter(fromRoutes);
    fromSocket.prepare("INSERT INTO parent (id) VALUES (1)").run();
    expect(counter(fromRoutes)).toBe(before + 1);
    fromRoutes.prepare("INSERT INTO parent (id) VALUES (2)").run();
    expect(counter(fromSocket)).toBe(before + 2);
  });
});

describe("connection lifetime", () => {
  it("restarts from zero on a new connection, so a counter-only key can repeat", async () => {
    const { openDatabase, closeDatabase } = await loadBundle();
    const first = openDatabase(file);
    createSchema(first);
    first.prepare("INSERT INTO parent (id, v) VALUES (1, 'first')").run();
    const keyThen = counter(first);
    expect(keyThen).toBeGreaterThan(0);
    closeDatabase(file);

    const second = openDatabase(file);
    expect(second).not.toBe(first);
    expect(counter(second)).toBe(0);

    // Different data, same counter value: a cache keyed on the counter alone
    // would return the first game's answer here.
    second.prepare("UPDATE parent SET v = 'second' WHERE id = 1").run();
    for (let i = counter(second); i < keyThen; i++) {
      second.prepare("UPDATE parent SET v = 'second' WHERE id = 1").run();
    }
    expect(counter(second)).toBe(keyThen);
    expect(second.prepare("SELECT v FROM parent").get()).toEqual({
      v: "second",
    });
  });

  it("is made safe by keying on the connection object as well as the counter", async () => {
    const { openDatabase, closeDatabase } = await loadBundle();
    const ids = new WeakMap<object, number>();
    let nextId = 1;
    const key = (db: Database.Database) => {
      if (!ids.has(db)) ids.set(db, nextId++);
      return `${ids.get(db)}:${counter(db)}:${dataVersion(db)}`;
    };

    const first = openDatabase(file);
    createSchema(first);
    first.prepare("INSERT INTO parent (id) VALUES (1)").run();
    const counterThen = counter(first);
    const keyThen = key(first);
    closeDatabase(file);

    // Drive the new connection to the same counter value and data_version
    // class: only the connection identity now tells the two apart.
    const second = openDatabase(file);
    while (counter(second) < counterThen) {
      second.prepare("UPDATE parent SET v = 'x' WHERE id = 1").run();
    }
    expect(counter(second)).toBe(counterThen);
    expect(key(second)).not.toBe(keyThen);
  });

  it("resets when the database file is deleted and recreated (Delete Game, same id)", async () => {
    const { openDatabase, closeDatabase } = await loadBundle();
    const first = openDatabase(file);
    createSchema(first);
    first.prepare("INSERT INTO parent (id) VALUES (1)").run();
    closeDatabase(file);
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(file + suffix, { force: true });
    }

    const second = openDatabase(file);
    expect(second).not.toBe(first);
    expect(counter(second)).toBe(0);
  });

  it("is not affected by a WAL checkpoint", async () => {
    const { openDatabase } = await loadBundle();
    const db = openDatabase(file);
    createSchema(db);
    db.prepare("INSERT INTO parent (id) VALUES (1)").run();
    const before = counter(db);
    db.pragma("wal_checkpoint(TRUNCATE)");
    expect(counter(db)).toBe(before);
    expect(db.pragma("journal_mode", { simple: true })).toBe("wal");
  });
});

describe("a second connection to the same file (must not happen in production)", () => {
  it("does not move this connection's counter, but does move data_version", async () => {
    const { openDatabase } = await loadBundle();
    const shared = openDatabase(file);
    createSchema(shared);
    shared.prepare("INSERT INTO parent (id) VALUES (1)").run();

    const counterBefore = counter(shared);
    const versionBefore = dataVersion(shared);

    const other = new Database(file);
    other.prepare("INSERT INTO parent (id) VALUES (2)").run();
    other.close();

    // The counter alone would have missed this write...
    expect(counter(shared)).toBe(counterBefore);
    // ...and data_version catches it.
    expect(dataVersion(shared)).not.toBe(versionBefore);
  });

  it("does not move data_version for the connection's own writes", async () => {
    const { openDatabase } = await loadBundle();
    const db = openDatabase(file);
    createSchema(db);
    const versionBefore = dataVersion(db);
    db.prepare("INSERT INTO parent (id) VALUES (1)").run();
    expect(dataVersion(db)).toBe(versionBefore);
  });
});
