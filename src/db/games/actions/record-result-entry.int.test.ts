// @vitest-environment node
/**
 * `recordResultEntry` on real SQLite: storing a pair's entry, and confirming
 * the board when both entries agree, as one transaction.
 */
import { and, asc, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import "@/db/test/route-fixture";
import { requireGameDb } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import { boardSubmissions } from "@/db/games/tables/submissions";
import {
  cancelBoardResult,
  confirmBoardResult,
  overrideBoardResult,
} from "@/db/games/actions/set-board-result";
import { seedGame } from "@/scripts/e2e/seed-game";
import type { BoardOutcome } from "@/model/score";

// The real rule, which one test makes throw to prove the transaction rolls back.
vi.mock("@/modules/play-flow", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/modules/play-flow")>();
  return { ...real, reconcileSubmissions: vi.fn(real.reconcileSubmissions) };
});
import { reconcileSubmissions } from "@/modules/play-flow";
import { recordResultEntry, type ResultEntry } from "./record-result-entry";

const outcome = (s: string) => s as BoardOutcome;

/** A started game with nothing played, and its first table's first board. */
async function freshBoard() {
  const game = await seedGame({
    scoring: "MP",
    tables: 3,
    rounds: 3,
    boardsPerRound: 2,
    play: "none",
  });
  const db = requireGameDb(game.gameId);
  const [first, second] = await db
    .select()
    .from(boards)
    .where(and(eq(boards.roundNumber, 1), eq(boards.tableNumber, 1)))
    .orderBy(asc(boards.boardNumber));
  const key = (row: typeof first) => ({
    section: row.section,
    roundNumber: row.roundNumber,
    tableNumber: row.tableNumber,
    boardNumber: row.boardNumber,
  });
  const entry = (
    side: "NS" | "EW",
    result: string,
    overrides: Partial<ResultEntry> = {},
  ): ResultEntry => ({
    ...key(first),
    side,
    result: outcome(result),
    lead: null,
    ...overrides,
  });
  const entries = () =>
    db
      .select({
        side: boardSubmissions.side,
        boardNumber: boardSubmissions.boardNumber,
        result: boardSubmissions.result,
        lead: boardSubmissions.lead,
      })
      .from(boardSubmissions)
      .orderBy(asc(boardSubmissions.side));
  const row = async (which = first) =>
    (
      await db
        .select()
        .from(boards)
        .where(
          and(
            eq(boards.section, which.section),
            eq(boards.roundNumber, which.roundNumber),
            eq(boards.tableNumber, which.tableNumber),
            eq(boards.boardNumber, which.boardNumber),
          ),
        )
    )[0];
  return { db, first, second, key, entry, entries, row };
}

describe("recordResultEntry", () => {
  it("stores the first entry and waits for the other pair", async () => {
    const t = await freshBoard();

    expect(await recordResultEntry(t.db, t.entry("NS", "3NTN="))).toEqual({
      status: "pending",
    });

    expect(await t.entries()).toEqual([
      {
        side: "NS",
        boardNumber: t.first.boardNumber,
        result: "3NTN=",
        lead: null,
      },
    ]);
    expect((await t.row()).status).toBe("NOT_PLAYED");
  });

  it("confirms when the second entry agrees, and clears the table's entries", async () => {
    const t = await freshBoard();
    await recordResultEntry(t.db, t.entry("NS", "4SN+1", { lead: "HA" }));

    const result = await recordResultEntry(
      t.db,
      t.entry("EW", "4SN+1", { lead: "HA" }),
    );

    expect(result).toEqual({
      status: "confirmed",
      boardNumber: t.first.boardNumber,
      result: "4SN+1",
      lead: "HA",
    });
    expect(await t.row()).toMatchObject({
      status: "CONFIRMED",
      confirmedResult: "4SN+1",
      confirmedLead: "HA",
      directorOverrideResult: null,
    });
    expect(await t.entries()).toEqual([]);
  });

  it("reports a clash and keeps both entries when they disagree", async () => {
    const t = await freshBoard();
    await recordResultEntry(t.db, t.entry("NS", "3NTN="));

    const result = await recordResultEntry(t.db, t.entry("EW", "3NTN-1"));

    expect(result).toMatchObject({
      status: "mismatch",
      ns: { result: "3NTN=" },
      ew: { result: "3NTN-1" },
    });
    expect((await t.entries()).map((e) => e.result)).toEqual([
      "3NTN-1",
      "3NTN=",
    ]);
    expect((await t.row()).confirmedResult).toBeNull();
  });

  it("reports a clash when the pairs entered different boards", async () => {
    const t = await freshBoard();
    await recordResultEntry(t.db, t.entry("NS", "3NTN="));

    const result = await recordResultEntry(
      t.db,
      t.entry("EW", "3NTN=", { ...t.key(t.second) }),
    );

    expect(result).toMatchObject({
      status: "mismatch",
      ns: { boardNumber: t.first.boardNumber },
      ew: { boardNumber: t.second.boardNumber },
    });
    expect((await t.row(t.first)).confirmedResult).toBeNull();
    expect((await t.row(t.second)).confirmedResult).toBeNull();
  });

  it("reports a clash when only the opening leads differ", async () => {
    const t = await freshBoard();
    await recordResultEntry(t.db, t.entry("NS", "3NTN=", { lead: "SA" }));
    expect(
      (await recordResultEntry(t.db, t.entry("EW", "3NTN=", { lead: "SK" })))
        .status,
    ).toBe("mismatch");
  });

  it("replaces a pair's earlier entry rather than adding a second", async () => {
    const t = await freshBoard();
    await recordResultEntry(t.db, t.entry("NS", "3NTN="));
    await recordResultEntry(t.db, t.entry("NS", "3NTN="));
    expect(
      (await recordResultEntry(t.db, t.entry("NS", "3NTN+1"))).status,
    ).toBe("pending");

    expect(await t.entries()).toEqual([
      {
        side: "NS",
        boardNumber: t.first.boardNumber,
        result: "3NTN+1",
        lead: null,
      },
    ]);
  });

  it("confirms after a clash once the pairs agree", async () => {
    const t = await freshBoard();
    await recordResultEntry(t.db, t.entry("NS", "3NTN="));
    await recordResultEntry(t.db, t.entry("EW", "4HS="));

    expect((await recordResultEntry(t.db, t.entry("EW", "3NTN="))).status).toBe(
      "confirmed",
    );
    expect((await t.row()).confirmedResult).toBe("3NTN=");
  });

  describe("refuses a board that no longer takes entries, storing nothing", () => {
    it.each([
      [
        "its result is confirmed",
        async (t: Awaited<ReturnType<typeof freshBoard>>) =>
          confirmBoardResult(t.db, t.key(t.first), outcome("2SE=")),
      ],
      [
        "the director overrode it",
        async (t: Awaited<ReturnType<typeof freshBoard>>) =>
          overrideBoardResult(t.db, t.key(t.first), outcome("4SN=")),
      ],
      [
        "the director cancelled it",
        async (t: Awaited<ReturnType<typeof freshBoard>>) =>
          cancelBoardResult(t.db, t.key(t.first), outcome("A50/50")),
      ],
      [
        "the director gave it a score without changing its status",
        async (t: Awaited<ReturnType<typeof freshBoard>>) =>
          t.db
            .update(boards)
            .set({ directorOverrideResult: outcome("A60/40") })
            .where(eq(boards.boardNumber, t.first.boardNumber)),
      ],
      [
        "a pair was absent for it",
        async (t: Awaited<ReturnType<typeof freshBoard>>) =>
          t.db
            .update(boards)
            .set({ status: "ABSENT" })
            .where(eq(boards.boardNumber, t.first.boardNumber)),
      ],
      [
        "it is a sit-out",
        async (t: Awaited<ReturnType<typeof freshBoard>>) =>
          t.db
            .update(boards)
            .set({ status: "SIT_OUT" })
            .where(eq(boards.boardNumber, t.first.boardNumber)),
      ],
    ])("when %s", async (_, close) => {
      const t = await freshBoard();
      await close(t);
      const before = await t.row();

      expect(await recordResultEntry(t.db, t.entry("NS", "3NTN="))).toEqual({
        status: "closed",
      });
      expect(await t.entries()).toEqual([]);
      expect(await t.row()).toEqual(before);
    });

    it("when the director ruled after one pair had entered: the ruling stands", async () => {
      const t = await freshBoard();
      await recordResultEntry(t.db, t.entry("NS", "3NTN="));
      await overrideBoardResult(t.db, t.key(t.first), outcome("5CS-1"));

      expect(
        (await recordResultEntry(t.db, t.entry("EW", "3NTN="))).status,
      ).toBe("closed");
      expect(await t.row()).toMatchObject({
        status: "OVERRIDDEN",
        directorOverrideResult: "5CS-1",
        confirmedResult: null,
      });
    });
  });

  it("refuses a board with no row (a key that names no board)", async () => {
    const t = await freshBoard();
    expect(
      await recordResultEntry(
        t.db,
        t.entry("NS", "3NTN=", { boardNumber: 999 }),
      ),
    ).toEqual({ status: "closed" });
    expect(await t.entries()).toEqual([]);
  });

  it("keeps each table's entries to itself", async () => {
    const t = await freshBoard();
    const [other] = await t.db
      .select()
      .from(boards)
      .where(and(eq(boards.roundNumber, 1), eq(boards.tableNumber, 2)));
    await recordResultEntry(t.db, t.entry("NS", "3NTN="));

    // The EW entry at ANOTHER table does not complete this table's pair.
    expect(
      (
        await recordResultEntry(
          t.db,
          t.entry("EW", "3NTN=", { ...t.key(other) }),
        )
      ).status,
    ).toBe("pending");
    expect((await t.row()).confirmedResult).toBeNull();
  });

  it("stores nothing when it fails part-way: the transaction rolls back", async () => {
    const t = await freshBoard();
    await recordResultEntry(t.db, t.entry("NS", "3NTN="));
    vi.mocked(reconcileSubmissions).mockImplementationOnce(() => {
      throw new Error("boom");
    });

    await expect(
      recordResultEntry(t.db, t.entry("EW", "3NTN=")),
    ).rejects.toThrow("boom");

    // The EW entry written inside the failed transaction is gone; NS's stays.
    expect(await t.entries()).toEqual([
      {
        side: "NS",
        boardNumber: t.first.boardNumber,
        result: "3NTN=",
        lead: null,
      },
    ]);
    expect((await t.row()).status).toBe("NOT_PLAYED");
  });
});
