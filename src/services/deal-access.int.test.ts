// @vitest-environment node
/**
 * When has a pair "played" a board, so that it may see the board's hands?
 * `hasPairPlayedBoard` decides; these tests pin each case on real SQLite.
 *
 * The rule: a played result (a contract or a pass-out) is recorded on the
 * pair's own row of the board. Being assigned the board, or being given an
 * artificial score for it, is not playing it.
 */
import { asc, and, eq, or } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import "@/db/test/route-fixture";
import { requireGameDb } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import {
  cancelBoardResult,
  confirmBoardResult,
  overrideBoardResult,
  setBoardSeatsSwapped,
} from "@/db/games/actions/set-board-result";
import { seedGame } from "@/scripts/e2e/seed-game";
import { hasPairPlayedBoard } from "@/services/deal-access";
import type { BoardOutcome } from "@/model/score";

type Db = ReturnType<typeof requireGameDb>;
const asOutcome = (s: string) => s as BoardOutcome;

/** A fresh started game with nothing played. */
async function unplayedGame() {
  const game = await seedGame({
    scoring: "MP",
    tables: 5,
    rounds: 5,
    boardsPerRound: 2,
    play: "none",
  });
  return { gameId: game.gameId, db: requireGameDb(game.gameId) };
}

/** The rows `pairId` plays, in round order. */
async function rowsOf(db: Db, pairId: string) {
  return db
    .select()
    .from(boards)
    .where(or(eq(boards.ns, pairId), eq(boards.ew, pairId)))
    .orderBy(asc(boards.roundNumber), asc(boards.boardNumber));
}

const keyOf = (row: {
  section: string;
  roundNumber: number;
  tableNumber: number;
  boardNumber: number;
}) => ({
  section: row.section,
  roundNumber: row.roundNumber,
  tableNumber: row.tableNumber,
  boardNumber: row.boardNumber,
});

describe("hasPairPlayedBoard", () => {
  let db: Db;
  let first: Awaited<ReturnType<typeof rowsOf>>[number];
  let second: Awaited<ReturnType<typeof rowsOf>>[number];

  // One game serves every case: each test uses a different board of A1NS.
  beforeAll(async () => {
    ({ db } = await unplayedGame());
    [first, second] = await rowsOf(db, "A1NS");
  });

  const played = (board: number, seat: string) =>
    hasPairPlayedBoard(db, board, seat);

  it("is false for every pair before any result is recorded", async () => {
    expect(first.ns).toBe("A1NS");
    for (const seat of ["A1NS", "A1EW", "A2NS", "A5EW"]) {
      expect(await played(first.boardNumber, seat)).toBe(false);
    }
  });

  it("is true for both pairs at the table once their result is confirmed", async () => {
    const row = (await rowsOf(db, "A2NS"))[0];
    await confirmBoardResult(db, keyOf(row), asOutcome("3NTN="));

    expect(await played(row.boardNumber, row.ns)).toBe(true);
    expect(await played(row.boardNumber, row.ew)).toBe(true);
  });

  it("is false for a pair that only shares the board number with the pairs who played it", async () => {
    // A board is played at several tables over the session. A result at one
    // table says nothing about the pairs at the others.
    const row = (await rowsOf(db, "A2NS"))[0];
    const others = (
      await db
        .select()
        .from(boards)
        .where(eq(boards.boardNumber, row.boardNumber))
    ).filter((r) => r.ns !== row.ns);
    expect(others.length).toBeGreaterThan(0);

    for (const other of others) {
      expect(await played(row.boardNumber, other.ns)).toBe(false);
      expect(await played(row.boardNumber, other.ew)).toBe(false);
    }
  });

  it("is false for a pair's later board while true for the one it has played", async () => {
    const [a, b] = await rowsOf(db, "A3NS");
    await confirmBoardResult(db, keyOf(a), asOutcome("4SN+1"));

    expect(await played(a.boardNumber, "A3NS")).toBe(true);
    expect(await played(b.boardNumber, "A3NS")).toBe(false);
  });

  it("counts a pass-out as played", async () => {
    const row = (await rowsOf(db, "A4NS"))[0];
    await confirmBoardResult(db, keyOf(row), asOutcome("PO"));
    expect(await played(row.boardNumber, "A4NS")).toBe(true);
  });

  it("does not count a board recorded as not played", async () => {
    const row = (await rowsOf(db, "A5NS"))[0];
    await confirmBoardResult(db, keyOf(row), asOutcome("NP"));
    expect(await played(row.boardNumber, "A5NS")).toBe(false);
  });

  describe("director rulings", () => {
    it("counts a result the director corrected to a played contract", async () => {
      await overrideBoardResult(db, keyOf(second), asOutcome("4SN="));
      expect(await played(second.boardNumber, "A1NS")).toBe(true);
      expect(await played(second.boardNumber, "A1EW")).toBe(true);
    });

    it.each([
      ["an artificial adjusted score", "A60/40"],
      ["an average", "AVE+"],
      ["a weighted assigned score", "W80*3NTN=;20*3NTN+1"],
    ])("does not count %s the players never played", async (_, ruling) => {
      const row = (await rowsOf(db, "A5EW"))[1];
      await overrideBoardResult(db, keyOf(row), asOutcome(ruling));
      expect(await played(row.boardNumber, row.ns)).toBe(false);
      expect(await played(row.boardNumber, row.ew)).toBe(false);
    });

    it("still counts a board the players confirmed and the director then cancelled", async () => {
      const row = (await rowsOf(db, "A3EW"))[0];
      await confirmBoardResult(db, keyOf(row), asOutcome("3NTN="));
      await cancelBoardResult(db, keyOf(row), asOutcome("A50/50"));

      expect(await played(row.boardNumber, row.ns)).toBe(true);
      expect(await played(row.boardNumber, row.ew)).toBe(true);
    });

    it("does not count a board the director cancelled with nothing ever entered", async () => {
      const row = (await rowsOf(db, "A4EW"))[1];
      await cancelBoardResult(db, keyOf(row), asOutcome("A50/50"));
      expect(await played(row.boardNumber, row.ns)).toBe(false);
    });

    it("counts a board played the wrong way round for both pairs at the table", async () => {
      const row = (await rowsOf(db, "A3NS"))[3];
      await confirmBoardResult(db, keyOf(row), asOutcome("2SE="));
      await setBoardSeatsSwapped(db, keyOf(row), true);

      expect(await played(row.boardNumber, row.ns)).toBe(true);
      expect(await played(row.boardNumber, row.ew)).toBe(true);
    });
  });

  it("is false for a seat nobody holds", async () => {
    expect(await played(first.boardNumber, "Z9NS")).toBe(false);
  });

  it("is false for a board number nobody plays", async () => {
    expect(await played(9999, "A1NS")).toBe(false);
  });

  it("is decided by the seat's own rows and nothing else", async () => {
    // Every row of the board A1NS played in round 1 except A1NS's own: a
    // result there must not reveal the board to A1NS.
    const { db: fresh } = await unplayedGame();
    const [mine] = await rowsOf(fresh, "A1NS");
    const theirs = await fresh
      .select()
      .from(boards)
      .where(
        and(
          eq(boards.boardNumber, mine.boardNumber),
          eq(boards.roundNumber, mine.roundNumber + 1),
        ),
      );
    for (const row of theirs) {
      await confirmBoardResult(fresh, keyOf(row), asOutcome("3NTN="));
    }

    expect(await hasPairPlayedBoard(fresh, mine.boardNumber, "A1NS")).toBe(
      false,
    );
  });
});
