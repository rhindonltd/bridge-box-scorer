import {
  apiRequest,
  createTestGame,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { setSectionMovement } from "@/db/games/actions/set-section-movement";
import { GET } from "./route";
function get(gameId: string, section: string | null, token?: string) {
  const query = section === null ? "" : `?section=${section}`;
  return GET(
    apiRequest(`/api/games/${gameId}/mismatch-candidates${query}`, {
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}
describe("GET /api/games/[gameId]/mismatch-candidates", () => {
  it("returns no candidates for a section that is not Swiss", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    await setSectionMovement(gameId, "A", {
      source: "MITCHELL",
      mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
    });
    const res = await get(gameId, "A", directorToken);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { candidates: [] },
    });
  });
  it("returns no candidates for a Swiss section that has not started", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    await setSectionMovement(gameId, "A", {
      source: "SWISS",
      swiss: { tables: 4, rounds: 5, boardsPerRound: 3 },
    });
    const res = await get(gameId, "A", directorToken);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      result: { candidates: [] },
    });
  });
  it("returns 400 when the section query parameter is missing", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await get(gameId, null, directorToken);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: "Missing section",
    });
  });
  it("returns 401 without the game's director token", async () => {
    const { gameId } = await createTestGame();
    expect((await get(gameId, "A")).status).toBe(401);
  });
  it("returns 404 when the game does not exist", async () => {
    expect((await get("ghost", "A", "tok")).status).toBe(404);
  });
});
