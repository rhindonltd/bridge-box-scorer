import {
  apiRequest,
  confirmBoards,
  createTestGame,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";

import { GET } from "./route";
function get(gameId: string, token?: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/finalise-check`, {
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}
async function checkOf(gameId: string, token: string) {
  const res = await get(gameId, token);
  expect(res.status).toBe(200);
  return res.json();
}
describe("GET /api/games/[gameId]/finalise-check", () => {
  it("says the game cannot be finalised before it starts", async () => {
    const { gameId, directorToken } = await createTestGame();
    await expect(checkOf(gameId, directorToken)).resolves.toEqual({
      success: true,
      result: {
        canFinalise: false,
        problems: [expect.objectContaining({ code: "NOT_STARTED" })],
      },
    });
  });
  it("gives the count alone when many results are outstanding", async () => {
    const { gameId, directorToken } = await startTestGame();
    await expect(checkOf(gameId, directorToken)).resolves.toEqual({
      success: true,
      result: {
        canFinalise: false,
        problems: [
          {
            code: "RESULTS_OUTSTANDING",
            message: "18 of 18 results are still outstanding.",
          },
        ],
      },
    });
  });
  it("names the boards when only a few results are outstanding", async () => {
    const { gameId, directorToken } = await startTestGame();
    await confirmBoards(gameId, { count: 16 });
    const body = await checkOf(gameId, directorToken);
    expect(body.result.canFinalise).toBe(false);
    expect(body.result.problems).toHaveLength(2);
    for (const problem of body.result.problems) {
      expect(problem).toMatchObject({
        code: "RESULTS_OUTSTANDING",
        section: "A",
        message: expect.stringMatching(/^No result yet: Round \d · Table \d/),
      });
    }
  });
  it("says the game can be finalised once every result is in", async () => {
    const { gameId, directorToken } = await startTestGame();
    await confirmBoards(gameId);
    await expect(checkOf(gameId, directorToken)).resolves.toEqual({
      success: true,
      result: { canFinalise: true, problems: [] },
    });
  });
  it("reports a finalised game as already finalised", async () => {
    const { gameId, directorToken } = await startTestGame();
    await confirmBoards(gameId);
    await finaliseGame(gameId);
    await expect(checkOf(gameId, directorToken)).resolves.toMatchObject({
      result: {
        canFinalise: false,
        problems: [expect.objectContaining({ code: "ALREADY_FINALISED" })],
      },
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
