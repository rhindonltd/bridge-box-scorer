import { describe, it, expect, vi, beforeEach } from "vitest";
import { testApiHandler } from "next-test-api-route-handler";

vi.mock("@/db/games", () => ({ getDb: vi.fn() }));
vi.mock("@/services/security/director-token", () => ({
  validateDirectorToken: vi.fn(),
}));
vi.mock("@/db/games/queries/expected-late-seats", () => ({
  readExpectedLateSeats: vi.fn(),
}));
import { getDb } from "@/db/games";
import { validateDirectorToken } from "@/services/security/director-token";
import { readExpectedLateSeats } from "@/db/games/queries/expected-late-seats";
import * as appHandler from "./route";

const DIRECTOR_HEADERS = { "x-director-token": "dir" };
const params = { gameId: "g1" };

describe("GET /api/games/[gameId]/expected-late-seats", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDb).mockResolvedValue({} as never);
    vi.mocked(validateDirectorToken).mockReturnValue(true);
    vi.mocked(readExpectedLateSeats).mockResolvedValue(new Set(["A1EW"]));
  });

  it("returns the expected-late seats as an array", async () => {
    await testApiHandler({
      appHandler,
      params,
      test: async ({ fetch }) => {
        const res = await fetch({ method: "GET", headers: DIRECTOR_HEADERS });
        await expect(res.json()).resolves.toEqual({
          success: true,
          result: { seats: ["A1EW"] },
        });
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
