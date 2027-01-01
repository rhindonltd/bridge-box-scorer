import {
  apiRequest,
  createTestGame,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { setSectionMovement } from "@/db/game/actions/set-section-movement";
import { materializeSwissRound } from "@/services/swiss/materialize-swiss-round";
import { GET } from "./route";

function get(gameId: string, token?: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/swiss-draw-status`, {
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}

describe("GET /api/games/[gameId]/swiss-draw-status", () => {
  it("gives a Swiss section's round in play and whether the next can be drawn", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 2 });
    await setSectionMovement(gameId, "A", {
      source: "SWISS",
      swiss: { tables: 2, rounds: 4, boardsPerRound: 2 },
    });
    await materializeSwissRound(
      gameId,
      "A",
      2,
      1,
      2,
      [
        { tableNumber: 1, ns: 1, ew: 3 },
        { tableNumber: 2, ns: 2, ew: 4 },
      ],
      null,
    );
    const res = await get(gameId, directorToken);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: {
        statuses: [{ section: "A", round: 1, nextRound: 2, ready: false }],
      },
    });
  });

  it("gives no statuses for a game with no Swiss section", async () => {
    const { gameId, directorToken } = await startTestGame();
    const res = await get(gameId, directorToken);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { statuses: [] },
    });
  });

  it("refuses a device without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      expect((await get(gameId, token)).status).toBe(401);
    }
  });
});
