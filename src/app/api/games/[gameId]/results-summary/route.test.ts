import { describe, it, expect, vi, beforeEach } from "vitest";
import { testApiHandler } from "next-test-api-route-handler";

vi.mock("@/db/games", () => ({ getDb: vi.fn() }));
vi.mock("@/services/security/director-token", () => ({
  validateDirectorToken: vi.fn(),
}));
vi.mock("@/db/games/queries/get-results-summary", () => ({
  getResultsSummary: vi.fn(),
}));

import { getDb } from "@/db/games";
import { validateDirectorToken } from "@/services/security/director-token";
import { getResultsSummary } from "@/db/games/queries/get-results-summary";
import * as appHandler from "./route";

const DIRECTOR_HEADERS = { "x-director-token": "dir" };

describe("GET /api/games/[gameId]/results-summary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(validateDirectorToken).mockReturnValue(true);
    vi.mocked(getDb).mockResolvedValue({} as never);
  });

  it("returns the results summary in a success envelope", async () => {
    vi.mocked(getResultsSummary).mockResolvedValue({
      totalPlayable: 4,
      finalized: 4,
      allResultsIn: true,
    });

    await testApiHandler({
      appHandler,
      params: { gameId: "g1" },
      test: async ({ fetch }) => {
        const res = await fetch({ method: "GET", headers: DIRECTOR_HEADERS });
        await expect(res.json()).resolves.toEqual({
          success: true,
          result: { totalPlayable: 4, finalized: 4, allResultsIn: true },
        });
      },
    });
  });

  it("returns 404 when the game is missing", async () => {
    vi.mocked(getDb).mockResolvedValue(null);

    await testApiHandler({
      appHandler,
      params: { gameId: "ghost" },
      test: async ({ fetch }) => {
        expect(
          (await fetch({ method: "GET", headers: DIRECTOR_HEADERS })).status,
        ).toBe(404);
      },
    });
  });
  it("returns 401 without a valid director token", async () => {
    vi.mocked(validateDirectorToken).mockReturnValue(false);
    await testApiHandler({
      appHandler,
      params: { gameId: "g1" },
      test: async ({ fetch }) => {
        expect((await fetch({ method: "GET" })).status).toBe(401);
      },
    });
  });
});
