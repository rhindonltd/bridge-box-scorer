// @vitest-environment node
/**
 * The event-score cache (`scoreGame`) on real SQLite.
 *
 * The one rule: what `scoreGame` returns is always what scoring the game's
 * current data returns. Every test makes a change, by one route or another,
 * then compares `scoreGame` with `freshScore` (the same scoring, with no
 * cache), and checks the change really moved the scores so the comparison is
 * not vacuous.
 */
import path from "node:path";
import Database from "better-sqlite3";
import { and, asc, eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  apiRequest,
  confirmBoards,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";

// Pass-through, with a hook one test uses to write while the score is being
// worked out.
const duringRead = vi.hoisted(() => ({ hook: null as null | (() => void) }));
vi.mock("@/db/games/queries/boards", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/db/games/queries/boards")>();
  return {
    ...real,
    findAllBoards: async (...args: Parameters<typeof real.findAllBoards>) => {
      const rows = await real.findAllBoards(...args);
      duringRead.hook?.();
      return rows;
    },
  };
});

import Sqlite from "better-sqlite3";
import { closeDb, getDb, requireGameDb, type Db } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { seedGame } from "@/scripts/e2e/seed-game";
import { scoreEvent } from "@/modules/scoring";
import {
  buildLeaderboards,
  readScoringInputs,
  rememberedScoreCount,
  scoreGame,
} from "@/services/leaderboard-service";
import { startRealStack } from "@/socket/test/real-stack";

/** Scoring the game's current data, with no cache: the reference. */
async function freshScore(db: Db, gameId: string) {
  const game = await findGameById(gameId);
  const { event, ruled, participants } = await readScoringInputs(db, {
    ...game!,
    gameId,
  });
  return scoreEvent(event, ruled, participants);
}

/** SQL statements prepared while `fn` runs. */
async function statements(fn: () => Promise<unknown>) {
  const prepare = vi.spyOn(Database.prototype, "prepare");
  try {
    await fn();
    return prepare.mock.calls.length;
  } finally {
    prepare.mockRestore();
  }
}

/** A started three-table Mitchell with every board played (all 3NT=). */
async function playedGame() {
  const game = await startTestGame();
  await confirmBoards(game.gameId);
  return { ...game, db: requireGameDb(game.gameId) };
}

/** Change one board's result at one table, so the scores really move. */
const SPOT = { tableNumber: 1, roundNumber: 1 };
const gameFile = (gameId: string) =>
  path.join(process.env.DATABASE_GAMES_URL!, `${gameId}.db`);

describe("scoreGame's cache", () => {
  it("answers again from memory, with no SQL, while nothing changes", async () => {
    const { db, gameId } = await playedGame();
    const first = await scoreGame(db, gameId);

    let second: unknown;
    const count = await statements(async () => {
      second = await scoreGame(db, gameId);
    });

    expect(second).toBe(first);
    expect(count).toBe(0);
    expect(first).toEqual(await freshScore(db, gameId));
  });

  it("gives the leaderboard from the same answer", async () => {
    const { db, gameId } = await playedGame();
    const score = await scoreGame(db, gameId);
    const board = await buildLeaderboards(db, gameId);
    expect(board.leaderboard).toBe(score.overall);
    expect(board.sections).toBe(score.sections);
  });

  it("hands out an answer nobody can change", async () => {
    const { db, gameId } = await playedGame();
    const score = await scoreGame(db, gameId);
    expect(() => {
      (score.sections as unknown[]).push("x");
    }).toThrow(TypeError);
    expect(() => {
      (score as { overall: unknown }).overall = null;
    }).toThrow(TypeError);
  });

  describe("scores afresh after a change made", () => {
    it("by an action (what routes and socket handlers call)", async () => {
      const { db, gameId } = await playedGame();
      const before = await scoreGame(db, gameId);

      await db
        .update(boards)
        .set({ confirmedResult: "7NTN=" })
        .where(
          and(
            eq(boards.tableNumber, SPOT.tableNumber),
            eq(boards.roundNumber, SPOT.roundNumber),
          ),
        );

      const after = await scoreGame(db, gameId);
      expect(after).toEqual(await freshScore(db, gameId));
      expect(after).not.toEqual(before);
    });

    it("by an HTTP route writing the game index (combined ranking)", async () => {
      // A started game's scoring type is fixed (the route refuses it), but a
      // multi-section game's combined ranking can be switched off at any time.
      const game = await seedGame({
        scoring: "MP",
        tables: 3,
        rounds: 3,
        boardsPerRound: 2,
        play: "all",
        scenario: { sections: 2 },
      });
      const db = requireGameDb(game.gameId);
      const before = await scoreGame(db, game.gameId);
      expect(before.overall).not.toBeNull();

      const { PATCH } = await import("@/app/api/games/[gameId]/route");
      const res = await PATCH(
        apiRequest(`/api/games/${game.gameId}`, {
          method: "PATCH",
          headers: { "x-director-token": game.directorToken },
          body: { combinedRanking: false },
        }),
        routeParams({ gameId: game.gameId }),
      );
      expect(res.status).toBe(200);

      const after = await scoreGame(db, game.gameId);
      expect(after).toEqual(await freshScore(db, game.gameId));
      expect(after.overall).toBeNull();
    });

    it("by an HTTP route writing the game's database (a withdrawn pair's treatment)", async () => {
      const game = await seedGame({
        scoring: "MP",
        tables: 5,
        rounds: 5,
        boardsPerRound: 2,
        play: "partial",
        finish: true,
        scenario: { withdraw: ["A1NS@3"], treatment: { A1NS: "AVERAGE" } },
      });
      const db = requireGameDb(game.gameId);
      const before = await scoreGame(db, game.gameId);

      const { PATCH } = await import("@/app/api/games/[gameId]/absences/route");
      const res = await PATCH(
        apiRequest(`/api/games/${game.gameId}/absences`, {
          method: "PATCH",
          headers: { "x-director-token": game.directorToken },
          body: { seat: "A1NS", treatment: "REMOVED" },
        }),
        routeParams({ gameId: game.gameId }),
      );
      expect(res.status).toBe(200);

      const after = await scoreGame(db, game.gameId);
      expect(after).toEqual(await freshScore(db, game.gameId));
      expect(after).not.toEqual(before);
    });

    it("by another connection to the game's file, while it is open", async () => {
      const { db, gameId } = await playedGame();
      const before = await scoreGame(db, gameId);

      const other = new Sqlite(gameFile(gameId));
      other
        .prepare(
          "UPDATE boards SET confirmed_result = '7NTN=' WHERE table_number = ? AND round_number = ?",
        )
        .run(SPOT.tableNumber, SPOT.roundNumber);
      other.close();

      const after = await scoreGame(db, gameId);
      expect(after).toEqual(await freshScore(db, gameId));
      expect(after).not.toEqual(before);
    });

    it("by another connection to the game index, while it is open", async () => {
      const { db, gameId } = await playedGame();
      const before = await scoreGame(db, gameId);

      const other = new Sqlite(
        path.join(process.env.DATABASE_URL!, "game-index.db"),
      );
      other
        .prepare("UPDATE games SET scoring_type = 'XIMP' WHERE game_id = ?")
        .run(gameId);
      other.close();

      const after = await scoreGame(db, gameId);
      expect(after).toEqual(await freshScore(db, gameId));
      expect(after.classification).not.toEqual(before.classification);
    });

    it("by anyone while the database was closed, once it is opened again", async () => {
      const { db, gameId } = await playedGame();
      const before = await scoreGame(db, gameId);

      closeDb(gameId);
      // The file changes while nobody has it open. The reopened connection's
      // change counter starts again from zero, as it did before.
      const other = new Sqlite(gameFile(gameId));
      other
        .prepare(
          "UPDATE boards SET confirmed_result = '7NTN=' WHERE table_number = ? AND round_number = ?",
        )
        .run(SPOT.tableNumber, SPOT.roundNumber);
      other.close();
      const reopened = getDb(gameId)!;

      const after = await scoreGame(reopened, gameId);
      expect(after).toEqual(await freshScore(reopened, gameId));
      expect(after).not.toEqual(before);
    });
  });

  describe("never keeps an answer it cannot vouch for", () => {
    it("scored inside a transaction that is then rolled back", async () => {
      // The hazard the revision exists for: a score worked out from writes
      // that are later undone must not be served afterwards.
      const { db, gameId } = await playedGame();
      const original = await freshScore(db, gameId);

      db.$client.exec("BEGIN");
      db.$client
        .prepare(
          "UPDATE boards SET confirmed_result = '7NTN=' WHERE table_number = ? AND round_number = ?",
        )
        .run(SPOT.tableNumber, SPOT.roundNumber);
      const inside = await scoreGame(db, gameId);
      db.$client.exec("ROLLBACK");

      expect(inside).not.toEqual(original);
      const after = await scoreGame(db, gameId);
      expect(after).toEqual(original);
      expect(after).toEqual(await freshScore(db, gameId));
    });

    it("scored while a write landed part-way through", async () => {
      const { db, gameId } = await playedGame();
      duringRead.hook = () => {
        duringRead.hook = null;
        db.$client
          .prepare(
            "UPDATE boards SET confirmed_result = '7NTN=' WHERE table_number = ? AND round_number = ?",
          )
          .run(SPOT.tableNumber, SPOT.roundNumber);
      };

      await scoreGame(db, gameId);
      // The first answer was worked out from the rows before the write. It is
      // filed under the revision from before the write, which can never come
      // back, so it is never served: the next call scores again and sees it.
      let next: unknown;
      const count = await statements(async () => {
        next = await scoreGame(db, gameId);
      });
      expect(count).toBeGreaterThan(0);
      expect(next).toEqual(await freshScore(db, gameId));
    });
  });

  describe("stays bounded", () => {
    it("keeps one answer per game however often the game changes", async () => {
      const { db, gameId } = await playedGame();
      await scoreGame(db, gameId);
      const kept = rememberedScoreCount();

      for (const result of ["4SN=", "3NTN-1", "2SE=", "6NTN=", "PO"]) {
        await db
          .update(boards)
          .set({ confirmedResult: result as never })
          .where(eq(boards.tableNumber, 1));
        await scoreGame(db, gameId);
      }

      expect(rememberedScoreCount()).toBe(kept);
    });

    it("keeps at most eight games, letting the least recently used go", async () => {
      const first = await playedGame();
      await scoreGame(first.db, first.gameId);
      const rest: Awaited<ReturnType<typeof playedGame>>[] = [];
      for (let i = 0; i < 9; i++) {
        const g = await playedGame();
        await scoreGame(g.db, g.gameId);
        // Keep the first game in use: it must survive.
        await scoreGame(first.db, first.gameId);
        rest.push(g);
      }

      expect(rememberedScoreCount()).toBe(8);
      expect(await statements(() => scoreGame(first.db, first.gameId))).toBe(0);
      // The oldest of the others was let go, and is scored again when asked.
      expect(
        await statements(() => scoreGame(rest[0].db, rest[0].gameId)),
      ).toBeGreaterThan(0);
    });
  });
});

describe("scoreGame's cache, with results entered on the real socket server", () => {
  let stack: Awaited<ReturnType<typeof startRealStack>>;
  afterAll(() => stack?.stop());

  it("scores afresh once two devices have confirmed a board", async () => {
    stack = await startRealStack();
    const db = requireGameDb(stack.gameId);
    const before = await scoreGame(db, stack.gameId);
    const [ns, ew] = await Promise.all([stack.connect(), stack.connect()]);

    // Two boards at two tables, so the played board has a field to score in.
    for (const group of [stack.groups[0], stack.groups[3]]) {
      const board = group[0];
      await stack.submit(ns, board.ns, board, "4SN+1");
      await stack.submit(ew, board.ew, board, "4SN+1");
    }
    const rows = await db
      .select()
      .from(boards)
      .where(eq(boards.status, "CONFIRMED"))
      .orderBy(asc(boards.boardNumber));
    expect(rows.length).toBeGreaterThan(0);

    const after = await scoreGame(db, stack.gameId);
    expect(after).toEqual(await freshScore(db, stack.gameId));
    expect(after).not.toEqual(before);
  });
});
