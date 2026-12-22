import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  confirmBoards,
  createTestGame,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real actions, which one test each makes fail to reach the 500 path.
vi.mock("@/db/game-index/actions/set-finalised", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/game-index/actions/set-finalised")
    >();
  return {
    ...real,
    finaliseGame: vi.fn(real.finaliseGame),
    reopenGame: vi.fn(real.reopenGame),
  };
});
import {
  reopenGame,
  finaliseGame,
} from "@/db/game-index/actions/set-finalised";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";

import { DELETE, POST } from "./route";
function call(
  handler: typeof POST,
  method: "POST" | "DELETE",
  gameId: string,
  token?: string,
) {
  return handler(
    apiRequest(`/api/games/${gameId}/finalise`, {
      method,
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}
async function finalisedAt(gameId: string) {
  return (await findGameById(gameId))?.finalisedAt ?? null;
}
describe("POST /api/games/[gameId]/finalise", () => {
  it("finalises a game whose results are all in, and tells the devices", async () => {
    const { gameId, directorToken } = await startTestGame();
    await confirmBoards(gameId);
    const res = await call(POST, "POST", gameId, directorToken);
    expect(res.status).toBe(200);
    expect(await finalisedAt(gameId)).not.toBeNull();
    const events = broadcasts();
    expect(events).toContainEqual(
      expect.objectContaining({
        room: `game:${gameId}`,
        event: "game:updated",
      }),
    );
    expect(events.length).toBeGreaterThan(1);
  });
  it("returns 409 and finalises nothing while results are outstanding", async () => {
    const { gameId, directorToken } = await startTestGame();
    const res = await call(POST, "POST", gameId, directorToken);
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: "Game cannot be finalised",
      problems: [expect.objectContaining({ code: "RESULTS_OUTSTANDING" })],
    });
    expect(await finalisedAt(gameId)).toBeNull();
    expect(broadcasts()).toEqual([]);
  });
  it("names the boards still to be played when only a few are outstanding", async () => {
    const { gameId, directorToken } = await startTestGame();
    await confirmBoards(gameId, { leave: 1 });
    const res = await call(POST, "POST", gameId, directorToken);
    expect(res.status).toBe(409);
    const body = (await res.json()) as { problems: { message: string }[] };
    expect(body.problems).toHaveLength(1);
    expect(body.problems[0].message).toMatch(/^No result yet: Round \d/);
  });
  it("returns 409 for a game that has not been started", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await call(POST, "POST", gameId, directorToken);
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({
      problems: [expect.objectContaining({ code: "NOT_STARTED" })],
    });
    expect(await finalisedAt(gameId)).toBeNull();
  });
  it("returns 409 for a game that is already finalised", async () => {
    const { gameId, directorToken } = await startTestGame();
    await confirmBoards(gameId);
    await finaliseGame(gameId);
    const res = await call(POST, "POST", gameId, directorToken);
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({
      problems: [expect.objectContaining({ code: "ALREADY_FINALISED" })],
    });
  });
  it("returns 401 and finalises nothing without the game's director token", async () => {
    const { gameId } = await startTestGame();
    await confirmBoards(gameId);
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      expect((await call(POST, "POST", gameId, token)).status).toBe(401);
    }
    expect(await finalisedAt(gameId)).toBeNull();
  });
  it("returns 404 for a game that does not exist", async () => {
    expect((await call(POST, "POST", "ghost", "tok")).status).toBe(404);
  });
});
describe("DELETE /api/games/[gameId]/finalise", () => {
  it("reopens a finalised game and tells the devices", async () => {
    const { gameId, directorToken } = await createTestGame();
    await finaliseGame(gameId);
    clearBroadcasts();
    const res = await call(DELETE, "DELETE", gameId, directorToken);
    expect(res.status).toBe(200);
    expect(await finalisedAt(gameId)).toBeNull();
    expect(broadcasts()).toContainEqual(
      expect.objectContaining({
        room: `game:${gameId}`,
        event: "game:updated",
      }),
    );
  });
  it("succeeds for a game that is already open", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await call(DELETE, "DELETE", gameId, directorToken);
    expect(res.status).toBe(200);
    expect(await finalisedAt(gameId)).toBeNull();
  });
  it("returns 401 and leaves the game finalised without the director token", async () => {
    const { gameId } = await createTestGame();
    await finaliseGame(gameId);
    const res = await call(DELETE, "DELETE", gameId);
    expect(res.status).toBe(401);
    expect(await finalisedAt(gameId)).not.toBeNull();
  });
  it("returns a generic 500 when reopening fails unexpectedly", async () => {
    const { gameId, directorToken } = await createTestGame();
    vi.mocked(reopenGame).mockRejectedValueOnce(new Error("db down"));
    const res = await call(DELETE, "DELETE", gameId, directorToken);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(broadcasts()).toEqual([]);
  });
  it("returns a generic 500 and leaves the game open when finalising fails unexpectedly", async () => {
    const { gameId, directorToken } = await startTestGame();
    await confirmBoards(gameId);
    vi.mocked(finaliseGame).mockRejectedValueOnce(new Error("disk full"));
    const res = await call(POST, "POST", gameId, directorToken);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(await finalisedAt(gameId)).toBeNull();
    expect(broadcasts()).toEqual([]);
  });
});
