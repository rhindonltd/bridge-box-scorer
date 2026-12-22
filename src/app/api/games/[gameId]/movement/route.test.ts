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

function get(gameId: string, query = "") {
  return GET(
    apiRequest(`/api/games/${gameId}/movement${query}`),
    routeParams({ gameId }),
  );
}

/** One board in section `section` at table 1, round 1, with an optional result. */
async function seedBoard(
  gameId: string,
  section: string,
  boardNumber: number,
  confirmedResult?: "3NTN=",
) {
  const db = (await getDb(gameId))!;
  const [match] = await db
    .insert(matches)
    .values({
      section,
      roundNumber: 1,
      kind: "PAIRS",
      scoredAsUnit: false,
      home: `${section}1NS`,
      opponent: `${section}1EW`,
      boardStart: boardNumber,
      boardEnd: boardNumber,
    })
    .returning({ id: matches.id });
  await createBoard(gameId, {
    section,
    roundNumber: 1,
    tableNumber: 1,
    boardNumber,
    copy: "A",
    ns: `${section}1NS`,
    ew: `${section}1EW`,
    status: confirmedResult ? "CONFIRMED" : undefined,
    confirmedResult,
    matchId: match.id,
  });
}

describe("GET /api/games/[gameId]/movement", () => {
  it("returns the movement of every section with how many boards are played", async () => {
    const { gameId } = await createTestGame();
    await seedBoard(gameId, "A", 1, "3NTN=");
    await seedBoard(gameId, "A", 2);
    const res = await get(gameId);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: {
        movement: {
          type: "PAIRS",
          tables: [
            {
              tableNumber: 1,
              rounds: [
                {
                  roundNumber: 1,
                  ns: "A1NS",
                  ew: "A1EW",
                  boardStart: 1,
                  boardEnd: 2,
                  played: 1,
                  total: 2,
                  hasPreviousGap: false,
                },
              ],
            },
          ],
        },
      },
    });
  });

  it("narrows the movement to the section in the query string", async () => {
    const { gameId } = await createTestGame();
    await seedBoard(gameId, "A", 1);
    await seedBoard(gameId, "B", 5);
    const res = await get(gameId, "?section=B");
    const body = (await res.json()) as {
      result: {
        movement: {
          tables: { rounds: { ns: string; boardStart: number }[] }[];
        };
      };
    };
    expect(res.status).toBe(200);
    expect(body.result.movement.tables).toHaveLength(1);
    expect(body.result.movement.tables[0].rounds).toMatchObject([
      { ns: "B1NS", boardStart: 5 },
    ]);
  });

  it("returns an empty movement before the game has started", async () => {
    const { gameId } = await createTestGame();
    const res = await get(gameId);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { movement: { type: "PAIRS", tables: [] } },
    });
  });

  it("returns 404 when the game does not exist", async () => {
    expect((await get("no-such-game")).status).toBe(404);
  });
});
