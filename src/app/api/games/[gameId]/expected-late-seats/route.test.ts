import {
  apiRequest,
  createTestGame,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { requireGameDb } from "@/db/games";
import { addExpectedLateSeat } from "@/db/games/queries/expected-late-seats";
import { GET } from "./route";
function get(gameId: string, token?: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/expected-late-seats`, {
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}
describe("GET /api/games/[gameId]/expected-late-seats", () => {
  it("returns the seats marked expected late", async () => {
    const { gameId, directorToken } = await createTestGame();
    const db = await requireGameDb(gameId);
    await addExpectedLateSeat(db, "A1EW");
    await addExpectedLateSeat(db, "A3NS");
    const res = await get(gameId, directorToken);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { result: { seats: string[] } };
    expect([...body.result.seats].sort()).toEqual(["A1EW", "A3NS"]);
  });
  it("returns an empty list when no seat is marked", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await get(gameId, directorToken);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { seats: [] },
    });
  });
  it("does not show another game's marked seats", async () => {
    const game = await createTestGame();
    const other = await createTestGame();
    await addExpectedLateSeat(await requireGameDb(other.gameId), "A2NS");
    const res = await get(game.gameId, game.directorToken);
    await expect(res.json()).resolves.toMatchObject({
      result: { seats: [] },
    });
  });
  it("returns 401 without the game's director token", async () => {
    const { gameId } = await createTestGame();
    expect((await get(gameId)).status).toBe(401);
  });
  it("returns 404 when the game does not exist", async () => {
    expect((await get("ghost", "tok")).status).toBe(404);
  });
});
