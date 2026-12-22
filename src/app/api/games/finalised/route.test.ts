import { apiRequest, createTestGame } from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { GET } from "./route";

describe("GET /api/games/finalised", () => {
  it("lists finalised games only, most recently finalised first", async () => {
    const open = await createTestGame();
    const earlier = await createTestGame();
    const later = await createTestGame();
    await finaliseGame(earlier.gameId);
    // finalisedAt has millisecond resolution; make the order unambiguous.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await finaliseGame(later.gameId);

    const res = await GET(apiRequest("/api/games/finalised"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      result: { games: { gameId: string; finalisedAt: string | null }[] };
    };
    expect(body.success).toBe(true);
    const ids = body.result.games.map((g) => g.gameId);
    expect(ids).toEqual(expect.arrayContaining([earlier.gameId, later.gameId]));
    expect(ids).not.toContain(open.gameId);
    expect(ids.indexOf(later.gameId)).toBeLessThan(ids.indexOf(earlier.gameId));
    expect(body.result.games.every((g) => g.finalisedAt !== null)).toBe(true);
  });
});
