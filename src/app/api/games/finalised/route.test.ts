import { apiRequest, createTestGame } from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { GET } from "./route";

describe("GET /api/games/finalised", () => {
  it("lists finalised games only, most recently finalised first", async () => {
    const open = await createTestGame();
    const earlier = await createTestGame();
    const later = await createTestGame();
    // finalisedAt has millisecond resolution; set the clock so the order is
    // unambiguous.
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2030-01-01T10:00:00Z"));
      await finaliseGame(earlier.gameId);
      vi.setSystemTime(new Date("2030-01-01T11:00:00Z"));
      await finaliseGame(later.gameId);
    } finally {
      vi.useRealTimers();
    }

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
