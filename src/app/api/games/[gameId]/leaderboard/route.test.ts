import {
  apiRequest,
  confirmBoards,
  createTestGame,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real function, which one test makes fail to reach the 500 path.
vi.mock("@/services/leaderboard-service", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/services/leaderboard-service")>();
  return { ...real, buildLeaderboards: vi.fn(real.buildLeaderboards) };
});
import { buildLeaderboards } from "@/services/leaderboard-service";
import { requireGameDb } from "@/db/games";
import { players } from "@/db/games/tables/players";
import { withoutNationalIds } from "@/lib/privacy/strip-national-ids";
import { GET } from "./route";

function get(gameId: string, headers: Record<string, string> = {}) {
  return GET(
    apiRequest(`/api/games/${gameId}/leaderboard`, { headers }),
    routeParams({ gameId }),
  );
}

describe("GET /api/games/[gameId]/leaderboard", () => {
  it("answers the standings to anyone, with no credential", async () => {
    const { gameId } = await startTestGame();
    await confirmBoards(gameId);

    const res = await get(gameId);

    expect(res.status).toBe(200);
    const { result } = await res.json();
    const expected = await buildLeaderboards(requireGameDb(gameId), gameId);
    expect(result).toEqual(
      JSON.parse(JSON.stringify(withoutNationalIds(expected))),
    );
    expect(result.leaderboard).not.toBeNull();
  });

  it("never sends a player's EBU number", async () => {
    const { gameId } = await startTestGame();
    await confirmBoards(gameId);
    await requireGameDb(gameId).update(players).set({ nationalId: "1234567" });

    const res = await get(gameId);

    const body = await res.text();
    expect(body).not.toContain("1234567");
    expect(body).not.toContain("nationalId");
    // The number is there to be withheld, not absent.
    const inputs = await buildLeaderboards(requireGameDb(gameId), gameId);
    expect(JSON.stringify(inputs)).toContain("1234567");
  });

  it("answers an empty game with no results yet, not an error", async () => {
    const { gameId } = await startTestGame();

    const res = await get(gameId);

    expect(res.status).toBe(200);
    const { result } = await res.json();
    expect(result).toHaveProperty("leaderboard");
    expect(result).toHaveProperty("sections");
  });

  it("answers 404 for a game that does not exist", async () => {
    const res = await get("0".repeat(32));
    expect(res.status).toBe(404);
    expect((await res.json()).success).toBe(false);
  });

  it("answers 500, not an empty ranking, when the results cannot be scored", async () => {
    const { gameId } = await createTestGame();
    vi.mocked(buildLeaderboards).mockRejectedValueOnce(new Error("boom"));

    const res = await get(gameId);

    expect(res.status).toBe(500);
    expect((await res.json()).success).toBe(false);
  });
});
