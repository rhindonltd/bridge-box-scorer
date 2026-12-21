import { describe, it, expect, vi, beforeEach } from "vitest";
import { testApiHandler } from "next-test-api-route-handler";

vi.mock("@/db/games", () => ({ getDb: vi.fn() }));
vi.mock("@/services/security/director-token", () => ({
  validateDirectorToken: vi.fn(),
}));
vi.mock("@/db/game-index/queries/find-game-by-id", () => ({
  findGameById: vi.fn(),
}));
vi.mock("@/db/games/actions/set-absence-treatment", () => ({
  setAbsenceTreatment: vi.fn(),
}));
vi.mock("@/socket/handlers/results/broadcast-results", () => ({
  broadcastLeaderboardChanged: vi.fn(),
}));
vi.mock("@/socket/websocket", () => ({ getIO: vi.fn(() => null) }));

import { getDb } from "@/db/games";
import { validateDirectorToken } from "@/services/security/director-token";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { setAbsenceTreatment } from "@/db/games/actions/set-absence-treatment";
import * as appHandler from "./route";

const HEADERS = {
  "x-director-token": "dir",
  "Content-Type": "application/json",
};
const params = { gameId: "g1" };
describe("/api/games/[gameId]/absences", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDb).mockResolvedValue({} as never);
    vi.mocked(validateDirectorToken).mockReturnValue(true);
    vi.mocked(findGameById).mockResolvedValue({
      gameType: "PAIRS",
      eventFormat: "STANDARD",
    } as never);
    vi.mocked(setAbsenceTreatment).mockResolvedValue(true);
  });

  it("PATCH sets the treatment", async () => {
    await testApiHandler({
      appHandler,
      params,
      test: async ({ fetch }) => {
        const res = await fetch({
          method: "PATCH",
          headers: HEADERS,
          body: JSON.stringify({ seat: "A1NS", treatment: "REMOVED" }),
        });
        expect(res.status).toBe(200);
        expect(setAbsenceTreatment).toHaveBeenCalledWith(
          "g1",
          "A1NS",
          "REMOVED",
        );
      },
    });
  });

  it("PATCH 404s for a seat with no absence", async () => {
    vi.mocked(setAbsenceTreatment).mockResolvedValue(false);
    await testApiHandler({
      appHandler,
      params,
      test: async ({ fetch }) => {
        const res = await fetch({
          method: "PATCH",
          headers: HEADERS,
          body: JSON.stringify({ seat: "A9NS", treatment: "REMOVED" }),
        });
        expect(res.status).toBe(404);
      },
    });
  });

  it("PATCH rejects a bad treatment and a non-director", async () => {
    await testApiHandler({
      appHandler,
      params,
      test: async ({ fetch }) => {
        const bad = await fetch({
          method: "PATCH",
          headers: HEADERS,
          body: JSON.stringify({ seat: "A1NS", treatment: "PENALISED" }),
        });
        expect(bad.status).toBe(400);
      },
    });
    vi.mocked(validateDirectorToken).mockReturnValue(false);
    await testApiHandler({
      appHandler,
      params,
      test: async ({ fetch }) => {
        const res = await fetch({
          method: "PATCH",
          headers: HEADERS,
          body: JSON.stringify({ seat: "A1NS", treatment: "REMOVED" }),
        });
        expect(res.status).not.toBe(200);
      },
    });
    expect(setAbsenceTreatment).not.toHaveBeenCalled();
  });
});
