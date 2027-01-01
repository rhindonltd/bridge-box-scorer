// @vitest-environment node
/**
 * `getRuledInstancesByBoard` reads many boards in one pass. It must give, for
 * each board, exactly the rows `getBoardInstances` gives for that board alone
 * (same rows, same order), so the scorecard can read every board it shows at
 * once without changing a figure. Checked on real SQLite for a game with a
 * withdrawal, director rulings and two sections.
 */
import Database from "better-sqlite3";
import { asc } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import "@/db/test/route-fixture";
import { requireGameDb } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import {
  cancelBoardResult,
  overrideBoardResult,
  setBoardSeatsSwapped,
} from "@/db/games/actions/set-board-result";
import { findBoardsByNumbers } from "@/db/games/queries/boards";
import { seedGame } from "@/scripts/e2e/seed-game";
import {
  getBoardInstances,
  getRuledInstancesByBoard,
} from "@/services/board-service";
import type { BoardOutcome } from "@/model/score";

/** What `getBoardInstances` shows, reduced to what the batch read returns. */
async function perBoard(
  db: ReturnType<typeof requireGameDb>,
  boardNumber: number,
  section?: string,
) {
  const instances = await getBoardInstances(db, boardNumber, { section });
  return instances.map((i) => ({
    section: i.section,
    roundNumber: i.roundNumber,
    tableNumber: i.tableNumber,
    boardNumber: i.boardNumber,
    ns: i.participants.ns,
    ew: i.participants.ew,
    currentResult: i.currentResult,
    status: i.status,
    seatsSwapped: i.seatsSwapped,
  }));
}

async function allBoardNumbers(db: ReturnType<typeof requireGameDb>) {
  const rows = await db
    .select({ boardNumber: boards.boardNumber })
    .from(boards)
    .orderBy(asc(boards.boardNumber));
  return [...new Set(rows.map((r) => r.boardNumber))];
}

describe("getRuledInstancesByBoard", () => {
  it("gives each board the rows getBoardInstances gives it, in the same order", async () => {
    const game = await seedGame({
      scoring: "MP",
      tables: 5,
      rounds: 5,
      boardsPerRound: 2,
      play: "partial",
      finish: true,
      scenario: {
        withdraw: ["A1NS@3"],
        treatment: { A1NS: "AVERAGE" },
        expectedLate: ["A3EW"],
      },
    });
    const db = requireGameDb(game.gameId);
    const keys = await db
      .select({
        section: boards.section,
        roundNumber: boards.roundNumber,
        tableNumber: boards.tableNumber,
        boardNumber: boards.boardNumber,
      })
      .from(boards)
      .orderBy(
        asc(boards.roundNumber),
        asc(boards.tableNumber),
        asc(boards.boardNumber),
      );
    await overrideBoardResult(db, keys[0], "A60/40" as BoardOutcome);
    await cancelBoardResult(db, keys[3], "A50/50" as BoardOutcome);
    await setBoardSeatsSwapped(db, keys[4], true);

    const numbers = await allBoardNumbers(db);
    const batch = await getRuledInstancesByBoard(db, numbers);

    expect([...batch.keys()].sort((a, b) => a - b)).toEqual(
      numbers.filter((n) => batch.has(n)),
    );
    for (const n of numbers) {
      expect(batch.get(n) ?? []).toEqual(await perBoard(db, n));
    }
    // It really saw rulings and absences, not a plain game.
    const statuses = new Set([...batch.values()].flat().map((i) => i.status));
    expect(statuses.has("CANCELLED")).toBe(true);
    expect([...batch.values()].flat().some((i) => i.seatsSwapped)).toBe(true);
  });

  it("reads only the boards asked for, and gives a board with no rows no entry", async () => {
    const game = await seedGame({
      scoring: "MP",
      tables: 5,
      rounds: 5,
      boardsPerRound: 2,
      play: "all",
    });
    const db = requireGameDb(game.gameId);

    const batch = await getRuledInstancesByBoard(db, [3, 4, 999]);

    expect([...batch.keys()].sort()).toEqual([3, 4]);
    expect(batch.get(3)).toEqual(await perBoard(db, 3));
  });

  it("restricts to one section when asked, as getBoardInstances does", async () => {
    const game = await seedGame({
      scoring: "MP",
      tables: 3,
      rounds: 3,
      boardsPerRound: 2,
      play: "all",
      scenario: { sections: 2 },
    });
    const db = requireGameDb(game.gameId);
    const numbers = await allBoardNumbers(db);

    const sectionB = await getRuledInstancesByBoard(db, numbers, {
      section: "B",
    });
    const everyone = await getRuledInstancesByBoard(db, numbers);

    for (const n of numbers) {
      expect(sectionB.get(n) ?? []).toEqual(await perBoard(db, n, "B"));
    }
    const rows = (m: typeof sectionB) => [...m.values()].flat();
    expect(rows(sectionB).every((i) => i.section === "B")).toBe(true);
    expect(rows(everyone).length).toBeGreaterThan(rows(sectionB).length);
  });

  it("asks the database for nothing when there are no boards", async () => {
    const game = await seedGame({
      scoring: "MP",
      tables: 3,
      rounds: 3,
      boardsPerRound: 2,
      play: "all",
    });
    const db = requireGameDb(game.gameId);

    const prepare = vi.spyOn(Database.prototype, "prepare");
    const rows = await findBoardsByNumbers(db, []);
    const statements = prepare.mock.calls.length;
    prepare.mockRestore();

    expect(rows).toEqual([]);
    expect(statements).toBe(0);
  });
});
