import {
  apiRequest,
  confirmBoards,
  createTestGame,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";

import { GET } from "./route";
function get(gameId: string, token?: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/results-summary`, {
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}
async function summaryOf(gameId: string, token: string) {
  const res = await get(gameId, token);
  expect(res.status).toBe(200);
  return res.json();
}
describe("GET /api/games/[gameId]/results-summary", () => {
  it("reports nothing playable before the game starts", async () => {
    const { gameId, directorToken } = await createTestGame();
    await expect(summaryOf(gameId, directorToken)).resolves.toEqual({
      success: true,
      result: { totalPlayable: 0, finalized: 0, allResultsIn: false },
    });
  });
  it("counts the boards with a final result as they come in", async () => {
    const { gameId, directorToken } = await startTestGame();
    await expect(summaryOf(gameId, directorToken)).resolves.toEqual({
      success: true,
      result: { totalPlayable: 18, finalized: 0, allResultsIn: false },
    });
    await confirmBoards(gameId, { count: 4 });
    await expect(summaryOf(gameId, directorToken)).resolves.toMatchObject({
      result: { totalPlayable: 18, finalized: 4, allResultsIn: false },
    });
  });
  it("reports every result in once all boards are confirmed", async () => {
    const { gameId, directorToken } = await startTestGame();
    await confirmBoards(gameId);
    await expect(summaryOf(gameId, directorToken)).resolves.toEqual({
      success: true,
      result: { totalPlayable: 18, finalized: 18, allResultsIn: true },
    });
  });
  it("returns 401 without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      expect((await get(gameId, token)).status).toBe(401);
    }
  });
  it("returns 404 when the game does not exist", async () => {
    expect((await get("ghost", "tok")).status).toBe(404);
  });
});
