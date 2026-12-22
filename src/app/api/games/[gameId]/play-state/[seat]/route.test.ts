import {
  apiRequest,
  createTestGame,
  routeParams,
  seatPair,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { GET } from "./route";

function get(gameId: string, seat: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/play-state/${seat}`),
    routeParams({ gameId, seat }),
  );
}

describe("GET /api/games/[gameId]/play-state/[seat]", () => {
  it("returns the seat's current round and boards in a started game, without a director token", async () => {
    const { gameId } = await startTestGame();
    const res = await get(gameId, "A1NS");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      result: {
        phase: { roundIndex: number };
        side: string;
        rounds: { roundNumber: number; boards: unknown[] }[];
      };
    };
    expect(body.success).toBe(true);
    expect(body.result.side).toBe("NS");
    expect(body.result.rounds.map((r) => r.roundNumber)).toEqual([1, 2, 3]);
    expect(body.result.rounds[0].boards).toHaveLength(2);
    expect(body.result.phase.roundIndex).toBe(0);
  });

  it("gives each seat its own side", async () => {
    const { gameId } = await startTestGame();
    const res = await get(gameId, "A1EW");
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      result: { side: "EW" },
    });
  });

  it("returns 404 for a seated pair whose game has not started", async () => {
    const { gameId } = await createTestGame({ tables: 3 });
    await seatPair(gameId, "A1NS");
    const res = await get(gameId, "A1NS");
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: "Play state not found",
    });
  });

  it("returns 404 for a seat nobody sits at", async () => {
    const { gameId } = await startTestGame();
    const res = await get(gameId, "A9NS");
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      error: "Play state not found",
    });
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await get("no-such-game", "A1NS");
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      error: "Game not found",
    });
  });
});
