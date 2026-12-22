import {
  apiRequest,
  createTestGame,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { getDb } from "@/db/games";
import { matches } from "@/db/games/tables/matches";
import { createBoard } from "@/db/games/actions/create-board";
import { GET } from "./route";

function get(gameId: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/boards`),
    routeParams({ gameId }),
  );
}

/** Put one board row per `[boardNumber, tableNumber]` into the game. */
async function seedBoards(gameId: string, rows: [number, number][]) {
  const db = (await getDb(gameId))!;
  const [match] = await db
    .insert(matches)
    .values({
      section: "A",
      roundNumber: 1,
      kind: "PAIRS",
      scoredAsUnit: false,
      home: "A1NS",
      opponent: "A1EW",
      boardStart: 1,
      boardEnd: 3,
    })
    .returning({ id: matches.id });
  for (const [boardNumber, tableNumber] of rows) {
    await createBoard(gameId, {
      section: "A",
      roundNumber: 1,
      tableNumber,
      boardNumber,
      copy: "A",
      ns: `A${tableNumber}NS`,
      ew: `A${tableNumber}EW`,
      matchId: match.id,
    });
  }
}

describe("GET /api/games/[gameId]/boards", () => {
  it("returns the distinct board numbers in order", async () => {
    const { gameId } = await createTestGame();
    await seedBoards(gameId, [
      [3, 1],
      [1, 1],
      [2, 1],
      [1, 2],
      [2, 2],
    ]);
    const res = await get(gameId);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { boards: [1, 2, 3] },
    });
  });

  it("returns an empty list before the game has started", async () => {
    const { gameId } = await createTestGame();
    const res = await get(gameId);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { boards: [] },
    });
  });

  it("returns 404 when the game does not exist", async () => {
    expect((await get("no-such-game")).status).toBe(404);
  });
});
