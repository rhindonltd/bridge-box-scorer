import {
  apiRequest,
  broadcasts,
  createTestGame,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real action, which one test makes fail to reach the 500 path.
vi.mock(
  "@/db/game-index/actions/update-tournament-level",
  async (importOriginal) => {
    const real =
      await importOriginal<
        typeof import("@/db/game-index/actions/update-tournament-level")
      >();
    return { updateTournamentLevel: vi.fn(real.updateTournamentLevel) };
  },
);
import { updateTournamentLevel } from "@/db/game-index/actions/update-tournament-level";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { PUT } from "./route";

function put(gameId: string, body: unknown, token?: string) {
  return PUT(
    apiRequest(`/api/games/${gameId}/tournament-level`, {
      method: "PUT",
      headers: token ? { "x-director-token": token } : {},
      body,
    }),
    routeParams({ gameId }),
  );
}

describe("PUT /api/games/[gameId]/tournament-level", () => {
  it("saves the level and tells the game's devices", async () => {
    const { gameId, directorToken } = await createTestGame();
    const before = (await findGameById(gameId))?.tournamentLevel;
    expect(before).not.toBe("NATIONAL_HEAT");
    const res = await put(
      gameId,
      { tournamentLevel: "NATIONAL_HEAT" },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect((await findGameById(gameId))?.tournamentLevel).toBe("NATIONAL_HEAT");
    expect(broadcasts()).toEqual([
      {
        room: `game:${gameId}`,
        event: "game:updated",
        payload: {
          game: expect.objectContaining({
            gameId,
            tournamentLevel: "NATIONAL_HEAT",
          }),
        },
      },
    ]);
  });

  it("still saves the level once the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    await finaliseGame(gameId);
    const res = await put(
      gameId,
      { tournamentLevel: "NATIONAL_HEAT" },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect((await findGameById(gameId))?.tournamentLevel).toBe("NATIONAL_HEAT");
  });

  it("returns 401 and changes nothing without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const other = await createTestGame();
    const before = (await findGameById(gameId))?.tournamentLevel;
    for (const token of [undefined, other.directorToken]) {
      const res = await put(
        gameId,
        { tournamentLevel: "NATIONAL_HEAT" },
        token,
      );
      expect(res.status).toBe(401);
    }
    expect((await findGameById(gameId))?.tournamentLevel).toBe(before);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 400 for an unknown level and changes nothing", async () => {
    const { gameId, directorToken } = await createTestGame();
    const before = (await findGameById(gameId))?.tournamentLevel;
    const res = await put(
      gameId,
      { tournamentLevel: "NONSENSE" },
      directorToken,
    );
    expect(res.status).toBe(400);
    expect((await findGameById(gameId))?.tournamentLevel).toBe(before);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await put(
      "no-such-game",
      { tournamentLevel: "NATIONAL_HEAT" },
      "tok",
    );
    expect(res.status).toBe(404);
  });
  it("returns a generic 500 and changes nothing when saving fails unexpectedly", async () => {
    const { gameId, directorToken } = await createTestGame();
    const before = (await findGameById(gameId))?.tournamentLevel;
    vi.mocked(updateTournamentLevel).mockRejectedValueOnce(
      new Error("disk full"),
    );
    const res = await put(
      gameId,
      { tournamentLevel: "NATIONAL_HEAT" },
      directorToken,
    );
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect((await findGameById(gameId))?.tournamentLevel).toBe(before);
    expect(broadcasts()).toEqual([]);
  });
});
