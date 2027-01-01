// @vitest-environment node
/**
 * `gameDataRevision` on real SQLite: it must move whenever the data a game is
 * scored from may have changed, however the change was made, and must refuse
 * (null) when it cannot vouch for the data. It may move when nothing relevant
 * changed; that only costs a recomputation.
 */
import path from "node:path";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { createTestGame, startTestGame } from "@/db/test/route-fixture";
import { closeDb, getDb, requireGameDb } from "@/db/games";
import { getDb as getGameIndexDb } from "@/db/game-index";
import { boards } from "@/db/games/tables/boards";
import { games } from "@/db/game-index/schema";
import { updateCombinedRanking } from "@/db/game-index/actions/update-combined-ranking";
import { confirmBoards } from "@/db/test/route-fixture";
import { gameDataRevision } from "./data-revision";

async function startedGame() {
  const game = await startTestGame();
  return { ...game, db: requireGameDb(game.gameId) };
}

const gameFile = (gameId: string) =>
  path.join(process.env.DATABASE_GAMES_URL!, `${gameId}.db`);
const indexFile = () => path.join(process.env.DATABASE_URL!, "game-index.db");

describe("gameDataRevision", () => {
  it("stays the same while the data is only read", async () => {
    const { db, gameId } = await startedGame();
    const before = gameDataRevision(db);

    await db.select().from(boards);
    await getGameIndexDb().select().from(games);
    db.$client.pragma("wal_checkpoint(TRUNCATE)");

    expect(before).not.toBeNull();
    expect(gameDataRevision(db)).toBe(before);
    expect(gameId).toBeTruthy();
  });

  it("moves on a write to the game's database", async () => {
    const { db, gameId } = await startedGame();
    const before = gameDataRevision(db);

    await confirmBoards(gameId, { count: 1 });

    expect(gameDataRevision(db)).not.toBe(before);
  });

  it("moves on a write to the game index (a setting scoring reads)", async () => {
    const { db, gameId } = await startedGame();
    const before = gameDataRevision(db);

    await updateCombinedRanking(gameId, false);

    expect(gameDataRevision(db)).not.toBe(before);
  });

  it("moves when ANOTHER game's index row changes (a harmless false move)", async () => {
    const { db } = await startedGame();
    const other = await createTestGame();
    const before = gameDataRevision(db);

    await updateCombinedRanking(other.gameId, false);

    expect(gameDataRevision(db)).not.toBe(before);
  });

  it("refuses to vouch while the game's database is inside a transaction", async () => {
    const { db } = await startedGame();
    let during: string | null = "not read";
    db.transaction((tx) => {
      tx.update(boards).set({ confirmedResult: "3NTN=" }).run();
      during = gameDataRevision(db);
    });
    expect(during).toBeNull();
    expect(gameDataRevision(db)).not.toBeNull();
  });

  it("refuses to vouch while the game index is inside a transaction", async () => {
    const { db } = await startedGame();
    const index = getGameIndexDb().$client;
    index.exec("BEGIN");
    try {
      expect(gameDataRevision(db)).toBeNull();
    } finally {
      index.exec("ROLLBACK");
    }
    expect(gameDataRevision(db)).not.toBeNull();
  });

  it("moves after a rolled-back write, never returning to a value that named other data", async () => {
    const { db } = await startedGame();
    const before = gameDataRevision(db);

    expect(() =>
      db.transaction((tx) => {
        tx.update(boards).set({ confirmedResult: "7NTN=" }).run();
        throw new Error("boom");
      }),
    ).toThrow("boom");

    // Nothing was committed, but the value moved: a false invalidation.
    expect(
      (await db.select().from(boards)).every((b) => b.confirmedResult === null),
    ).toBe(true);
    expect(gameDataRevision(db)).not.toBe(before);
  });

  it("moves when the game's database is closed and opened again, though its counter restarts", async () => {
    const { db, gameId } = await startedGame();
    const before = gameDataRevision(db);

    const changesThen = db.$client
      .prepare("SELECT total_changes()")
      .pluck()
      .get() as number;
    const versionThen = db.$client.pragma("data_version", { simple: true });

    closeDb(gameId);
    const reopened = getDb(gameId)!;
    // Bring the new connection's counter to exactly the old one's, with
    // writes that change the data, so the counters alone could not tell them
    // apart: only which connection it is can.
    const bump = reopened.$client.prepare(
      "UPDATE boards SET confirmed_result = '4SN=' WHERE rowid = (SELECT min(rowid) FROM boards)",
    );
    const counter = reopened.$client.prepare("SELECT total_changes()").pluck();
    while ((counter.get() as number) < changesThen) bump.run();

    expect(reopened.$client).not.toBe(db.$client);
    expect(counter.get()).toBe(changesThen);
    expect(reopened.$client.pragma("data_version", { simple: true })).toBe(
      versionThen,
    );
    expect(gameDataRevision(reopened)).not.toBe(before);
  });

  it("moves on a write through another connection to the game's file", async () => {
    const { db, gameId } = await startedGame();
    const before = gameDataRevision(db);

    const other = new Database(gameFile(gameId));
    other.prepare("UPDATE boards SET confirmed_result = '3NTN='").run();
    other.close();

    expect(gameDataRevision(db)).not.toBe(before);
  });

  it("moves on a write through another connection to the game index", async () => {
    const { db, gameId } = await startedGame();
    const before = gameDataRevision(db);

    const other = new Database(indexFile());
    other
      .prepare("UPDATE games SET combined_ranking = 0 WHERE game_id = ?")
      .run(gameId);
    other.close();

    expect(gameDataRevision(db)).not.toBe(before);
  });

  it("sees a write made by the other app bundle (a separate copy of the code)", async () => {
    const { db, gameId } = await startedGame();
    const before = gameDataRevision(db);

    // The route bundle and the socket bundle each load their own copy of every
    // module, and share one connection per file through `globalThis`.
    vi.resetModules();
    const otherBundle = await import("@/db/games");
    const otherDb = otherBundle.requireGameDb(gameId);
    await otherDb
      .update(boards)
      .set({ confirmedResult: "4SN=" })
      .where(eq(boards.boardNumber, 1));

    expect(gameDataRevision(db)).not.toBe(before);
  });
});
