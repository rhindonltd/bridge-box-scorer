import { describe, it, expect, vi, beforeEach } from "vitest";
import { testApiHandler } from "next-test-api-route-handler";

vi.mock("@/db/games", () => ({ getDb: vi.fn() }));
vi.mock("@/services/security/director-token", () => ({
  validateDirectorToken: vi.fn(),
}));
vi.mock("@/db/game-index/queries/find-game-by-id", () => ({
  findGameById: vi.fn(),
}));
vi.mock("@/db/games/queries/find-teams-roster", () => ({
  findTeamsRoster: vi.fn(),
}));
import { getDb } from "@/db/games";
import { validateDirectorToken } from "@/services/security/director-token";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { findTeamsRoster } from "@/db/games/queries/find-teams-roster";
import * as appHandler from "./route";

const DIRECTOR_HEADERS = { "x-director-token": "dir" };
const params = { gameId: "g1" };

describe("GET /api/games/[gameId]/teams", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDb).mockResolvedValue({} as never);
    vi.mocked(validateDirectorToken).mockReturnValue(true);
    vi.mocked(findGameById).mockResolvedValue({ gameType: "TEAMS" } as never);
    vi.mocked(findTeamsRoster).mockResolvedValue([{ team: "T1" }] as never);
  });

  it("returns the teams roster for a teams event", async () => {
    await testApiHandler({
      appHandler,
      params,
      test: async ({ fetch }) => {
        const res = await fetch({ method: "GET", headers: DIRECTOR_HEADERS });
        await expect(res.json()).resolves.toEqual({
          success: true,
          result: { roster: [{ team: "T1" }] },
        });
      },
    });
  });

  it("returns an empty roster for a pairs event", async () => {
    vi.mocked(findGameById).mockResolvedValue({ gameType: "PAIRS" } as never);
    await testApiHandler({
      appHandler,
      params,
      test: async ({ fetch }) => {
        const res = await fetch({ method: "GET", headers: DIRECTOR_HEADERS });
        await expect(res.json()).resolves.toEqual({
          success: true,
          result: { roster: [] },
        });
        expect(findTeamsRoster).not.toHaveBeenCalled();
      },
    });
  });

  it("returns 401 without a valid director token", async () => {
    vi.mocked(validateDirectorToken).mockReturnValue(false);
    await testApiHandler({
      appHandler,
      params,
      test: async ({ fetch }) => {
        expect((await fetch({ method: "GET" })).status).toBe(401);
      },
    });
  });
});
