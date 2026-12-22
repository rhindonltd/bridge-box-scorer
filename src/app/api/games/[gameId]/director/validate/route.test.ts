import {
  apiRequest,
  createTestGame,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { GET } from "./route";
function get(gameId: string, token?: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/director/validate`, {
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}
describe("GET /api/games/[gameId]/director/validate", () => {
  it("confirms the game's own director token", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await get(gameId, directorToken);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { valid: true },
    });
  });
  it("returns 401 for a missing, unknown or other game's token", async () => {
    const { gameId } = await createTestGame();
    const other = await createTestGame();
    for (const token of [undefined, "stale-token", other.directorToken]) {
      expect((await get(gameId, token)).status).toBe(401);
    }
  });
  it("returns 404 when the game does not exist", async () => {
    expect((await get("missing", "tok")).status).toBe(404);
  });
});
