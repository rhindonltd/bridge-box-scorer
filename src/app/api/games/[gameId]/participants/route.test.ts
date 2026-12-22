import {
  apiRequest,
  createTestGame,
  routeParams,
  seatPair,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { GET } from "./route";

function get(gameId: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/participants`),
    routeParams({ gameId }),
  );
}

describe("GET /api/games/[gameId]/participants", () => {
  it("returns the seated pairs, without their secret", async () => {
    const { gameId } = await createTestGame();
    const { token } = await seatPair(gameId, "A1NS");
    await seatPair(gameId, "A1EW");
    const res = await get(gameId);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      result: {
        pairs: { initialSeat: string; player1: { lastName: string } }[];
      };
    };
    expect(body.result.pairs.map((p) => p.initialSeat).sort()).toEqual([
      "A1EW",
      "A1NS",
    ]);
    expect(
      body.result.pairs.find((p) => p.initialSeat === "A1NS")?.player1,
    ).toMatchObject({ lastName: "A1NS" });
    expect(JSON.stringify(body)).not.toContain(token);
  });

  it("returns an empty list when nobody is seated", async () => {
    const { gameId } = await createTestGame();
    const res = await get(gameId);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { pairs: [] },
    });
  });

  it("returns 404 when the game does not exist", async () => {
    expect((await get("no-such-game")).status).toBe(404);
  });
});
