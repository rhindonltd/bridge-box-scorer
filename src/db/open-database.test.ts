import { describe, it, expect, vi, beforeEach } from "vitest";
import path from "path";

const { created, DatabaseCtor } = vi.hoisted(() => {
  const created: Array<{
    pragma: ReturnType<typeof vi.fn>;
    close: (() => void) | ReturnType<typeof vi.fn>;
    open: boolean;
  }> = [];
  // A real (non-arrow) constructor so `new Database(...)` works under the mock.
  // `nextClose`, when set, overrides the underlying close for the NEXT opened
  // connection (consumed once) so a test can make the real close throw before
  // `openDatabase` captures and wraps it.
  function DatabaseCtor(this: unknown) {
    const custom = DatabaseCtor.nextClose;
    DatabaseCtor.nextClose = undefined;
    const conn = {
      pragma: vi.fn(),
      open: true,
      close:
        custom ??
        vi.fn(() => {
          conn.open = false;
        }),
    };
    created.push(conn);
    return conn as unknown as void;
  }
  DatabaseCtor.nextClose = undefined as undefined | (() => void);
  return { created, DatabaseCtor };
});

vi.mock("better-sqlite3", () => ({ default: DatabaseCtor }));
vi.mock("@/lib/log", () => ({ logger: { error: vi.fn() } }));

import {
  openDatabase,
  closeAllDatabases,
  closeDatabase,
  openConnectionCount,
} from "./open-database";
import { logger } from "@/lib/log";

describe("open-database", () => {
  beforeEach(() => {
    // Drain any connections a previous test left in the module-level registry
    // BEFORE clearing mocks, so each test starts from an empty registry.
    closeAllDatabases();
    vi.clearAllMocks();
    created.length = 0;
  });

  it("applies the durability pragmas and registers the connection", () => {
    const db = openDatabase("/tmp/x.db");

    expect(db.pragma).toHaveBeenCalledWith("journal_mode = WAL");
    expect(db.pragma).toHaveBeenCalledWith("synchronous = NORMAL");
    expect(db.pragma).toHaveBeenCalledWith("busy_timeout = 5000");
    expect(openConnectionCount()).toBe(1);
  });

  it("de-registers a connection closed directly by a caller", () => {
    const db = openDatabase("/tmp/x.db");
    expect(openConnectionCount()).toBe(1);

    db.close();
    expect(openConnectionCount()).toBe(0);
  });

  it("checkpoints and closes every open connection", () => {
    const a = openDatabase("/tmp/a.db") as unknown as {
      pragma: ReturnType<typeof vi.fn>;
    };
    const b = openDatabase("/tmp/b.db") as unknown as {
      pragma: ReturnType<typeof vi.fn>;
    };
    expect(openConnectionCount()).toBe(2);

    closeAllDatabases();

    // Each connection was checkpointed (folding the WAL back) before closing,
    // and the registry is fully drained.
    expect(a.pragma).toHaveBeenCalledWith("wal_checkpoint(TRUNCATE)");
    expect(b.pragma).toHaveBeenCalledWith("wal_checkpoint(TRUNCATE)");
    expect(openConnectionCount()).toBe(0);
  });

  it("continues closing others when one checkpoint throws", () => {
    const a = openDatabase("/tmp/a.db") as unknown as {
      pragma: ReturnType<typeof vi.fn>;
    };
    openDatabase("/tmp/b.db");
    a.pragma.mockImplementation((p: string) => {
      if (p === "wal_checkpoint(TRUNCATE)") throw new Error("checkpoint fail");
    });

    closeAllDatabases();

    // Despite a's failure, the registry is still fully drained.
    expect(openConnectionCount()).toBe(0);
  });

  it("continues draining when a connection's close throws", () => {
    // `openDatabase` captures the original `close` up front and wraps it, so we
    // must make the underlying close throw BEFORE opening the connection.
    DatabaseCtor.nextClose = () => {
      throw new Error("close fail");
    };
    openDatabase("/tmp/a.db");
    openDatabase("/tmp/b.db");

    closeAllDatabases();

    // Despite the first connection's close throwing, the registry is drained.
    expect(openConnectionCount()).toBe(0);
  });

  it("gives every caller the same connection to a file", () => {
    const a = openDatabase("/tmp/x.db");
    // A relative path to the same file resolves to the same connection.
    const b = openDatabase(path.relative(process.cwd(), "/tmp/x.db"));
    expect(b).toBe(a);
    expect(created).toHaveLength(1);
    expect(openConnectionCount()).toBe(1);
  });

  it("opens a fresh connection once the old one is closed", () => {
    const a = openDatabase("/tmp/x.db");
    a.close();
    const b = openDatabase("/tmp/x.db");
    expect(b).not.toBe(a);
    expect(openConnectionCount()).toBe(1);
    // Closing the old connection again leaves its replacement registered.
    a.close();
    expect(openDatabase("/tmp/x.db")).toBe(b);
    expect(openConnectionCount()).toBe(1);
  });

  it("shares connections across separate copies of this module", async () => {
    // The custom server and the Next.js routes each load their own copy.
    const a = openDatabase("/tmp/x.db");
    vi.resetModules();
    const other = await import("./open-database");
    expect(other.openDatabase("/tmp/x.db")).toBe(a);
    other.closeDatabase("/tmp/x.db");
    expect(a.open).toBe(false);
    expect(openConnectionCount()).toBe(0);
  });

  it("closeDatabase checkpoints and closes one file's connection", () => {
    const a = openDatabase("/tmp/a.db") as unknown as {
      pragma: ReturnType<typeof vi.fn>;
      open: boolean;
    };
    openDatabase("/tmp/b.db");
    closeDatabase("/tmp/a.db");
    expect(a.pragma).toHaveBeenCalledWith("wal_checkpoint(TRUNCATE)");
    expect(a.open).toBe(false);
    expect(openConnectionCount()).toBe(1);
  });

  it("closeDatabase does nothing for a file that isn't open", () => {
    closeDatabase("/tmp/never.db");
    expect(openConnectionCount()).toBe(0);
  });

  it("closeDatabase logs a failed checkpoint or close and still drops it", () => {
    DatabaseCtor.nextClose = () => {
      throw new Error("close fail");
    };
    const a = openDatabase("/tmp/a.db") as unknown as {
      pragma: ReturnType<typeof vi.fn>;
    };
    a.pragma.mockImplementation((p: string) => {
      if (p === "wal_checkpoint(TRUNCATE)") throw new Error("checkpoint fail");
    });
    closeDatabase("/tmp/a.db");
    expect(logger.error).toHaveBeenCalledTimes(2);
    expect(openConnectionCount()).toBe(0);
  });
});
