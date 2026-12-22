import {
  apiRequest,
  createTestGame,
  routeParams,
  seatPair,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { GET } from "./route";

function verify(gameId: string, seat: string, token?: string) {
  return GET(
    apiRequest(
      `/api/games/${gameId}/participants/${encodeURIComponent(seat)}/verify`,
      { headers: token ? { "x-player-token": token } : {} },
    ),
    routeParams({ gameId, seat }),
  );
}

describe("GET /api/games/[gameId]/participants/[seat]/verify", () => {
  it("reports held: true when the token is the seat's secret", async () => {
    const { gameId } = await createTestGame();
    const { token } = await seatPair(gameId, "A1NS");
    const res = await verify(gameId, "A1NS", token);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { held: true },
    });
  });

  it("reports held: false (not a 401) for another seat's token, a wrong token or no token", async () => {
    const { gameId } = await createTestGame();
    const north = await seatPair(gameId, "A1NS");
    const east = await seatPair(gameId, "A1EW");
    for (const token of [east.token, "wrong", undefined]) {
      const res = await verify(gameId, north.seat, token);
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toMatchObject({
        success: true,
        result: { held: false },
      });
    }
  });

  it("reports held: false for a seat nobody has taken", async () => {
    const { gameId } = await createTestGame();
    const { token } = await seatPair(gameId, "A1NS");
    const res = await verify(gameId, "A2NS", token);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      result: { held: false },
    });
  });

  it("does not accept a token from a different game", async () => {
    const first = await createTestGame();
    const second = await createTestGame();
    const { token } = await seatPair(first.gameId, "A1NS");
    await seatPair(second.gameId, "A1NS");
    const res = await verify(second.gameId, "A1NS", token);
    await expect(res.json()).resolves.toMatchObject({
      result: { held: false },
    });
  });

  it("rejects a malformed seat with 400", async () => {
    const { gameId } = await createTestGame();
    const res = await verify(gameId, "not-a-seat", "secret");
    expect(res.status).toBe(400);
  });

  it("returns 404 when the game does not exist", async () => {
    expect((await verify("no-such-game", "A1NS", "secret")).status).toBe(404);
  });
});
