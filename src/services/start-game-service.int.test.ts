/**
 * What starting a game writes, on a real game database: every section's
 * boards together or none at all, nothing twice, and for a Swiss event only
 * round 1 with each seat's stable pair id. The plans themselves (which layout
 * each kind of event gets) are in `start-game-service.plan.test.ts`.
 */
import { createTestGame, seatPair } from "@/db/test/route-fixture";
import { describe, expect, it } from "vitest";
import { asc } from "drizzle-orm";
import { requireGameDb } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import { seatOccupancy } from "@/db/games/tables/seat-occupancy";
import { createSection } from "@/db/games/actions/create-section";
import { setSectionMovement } from "@/db/games/actions/set-section-movement";
import type { SelectedMovement } from "@/model/selected-movement";
import { startGame } from "./start-game-service";

const mitchell = (tables: number): SelectedMovement => ({
  source: "MITCHELL",
  mitchell: { tables, rounds: 3, boardsPerRound: 2 },
});

/** A game with these sections, their movements, and every seat taken but `empty`. */
async function gameWith(
  sections: { section: string; tables: number; movement: SelectedMovement }[],
  empty: string[] = [],
) {
  const { gameId } = await createTestGame({ tables: sections[0].tables });
  for (const [i, s] of sections.entries()) {
    if (i > 0)
      await createSection(gameId, { section: s.section, tables: s.tables });
    await setSectionMovement(gameId, s.section, s.movement);
    for (let t = 1; t <= s.tables; t++) {
      for (const dir of ["NS", "EW"]) {
        const seat = `${s.section}${t}${dir}`;
        if (!empty.includes(seat)) await seatPair(gameId, seat);
      }
    }
  }
  return gameId;
}

const boardRows = (gameId: string) =>
  requireGameDb(gameId)
    .select()
    .from(boards)
    .orderBy(
      asc(boards.section),
      asc(boards.roundNumber),
      asc(boards.tableNumber),
      asc(boards.boardNumber),
    );

describe("startGame (real game database)", () => {
  it("writes every section's boards at once when all are valid", async () => {
    const gameId = await gameWith([
      { section: "A", tables: 3, movement: mitchell(3) },
      { section: "B", tables: 3, movement: mitchell(3) },
    ]);

    const result = await startGame(gameId);

    expect(result.canStart).toBe(true);
    const rows = await boardRows(gameId);
    // 3 tables x 3 rounds x 2 boards in each section.
    for (const section of ["A", "B"]) {
      expect(rows.filter((r) => r.section === section)).toHaveLength(18);
    }
  });

  it("writes nothing in any section when one section is short", async () => {
    const gameId = await gameWith(
      [
        { section: "A", tables: 3, movement: mitchell(3) },
        { section: "B", tables: 3, movement: mitchell(3) },
      ],
      // Two empty seats: more than one table's sit-out can absorb.
      ["B2NS", "B3NS"],
    );

    const result = await startGame(gameId);

    expect(result.canStart).toBe(false);
    expect(await boardRows(gameId)).toEqual([]);
  });

  it("a second start writes nothing more", async () => {
    const gameId = await gameWith([
      { section: "A", tables: 3, movement: mitchell(3) },
    ]);
    await startGame(gameId);
    const first = await boardRows(gameId);

    const again = await startGame(gameId);

    expect(again.problems.map((p) => p.code)).toEqual(["ALREADY_STARTED"]);
    expect(await boardRows(gameId)).toEqual(first);
  });

  it("writes only Swiss round 1, and stamps each seat with its pair's stable id", async () => {
    const gameId = await gameWith([
      {
        section: "A",
        tables: 2,
        movement: {
          source: "SWISS",
          swiss: { tables: 2, rounds: 5, boardsPerRound: 3 },
        },
      },
    ]);

    expect((await startGame(gameId)).canStart).toBe(true);

    const rows = await boardRows(gameId);
    // 2 tables x 3 boards, all in round 1.
    expect(rows).toHaveLength(6);
    expect(new Set(rows.map((r) => r.roundNumber))).toEqual(new Set([1]));
    const anchors = await requireGameDb(gameId)
      .select({ seat: seatOccupancy.seat, anchorId: seatOccupancy.anchorId })
      .from(seatOccupancy)
      .orderBy(asc(seatOccupancy.seat));
    expect(anchors).toEqual([
      { seat: "A1EW", anchorId: "A3" },
      { seat: "A1NS", anchorId: "A1" },
      { seat: "A2EW", anchorId: "A4" },
      { seat: "A2NS", anchorId: "A2" },
    ]);
  });
});
