import {
  apiRequest,
  broadcasts,
  createTestGame,
  gameChanged,
  gamesChanged,
  routeParams,
} from "@/db/test/route-fixture";
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, vi } from "vitest";
// The real action, which one test makes fail to reach the "sessions could not
// be removed" path.
vi.mock("@/db/system/actions/purge-login-sessions", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/system/actions/purge-login-sessions")
    >();
  return {
    ...real,
    deleteDirectorSessionsForGame: vi.fn(real.deleteDirectorSessionsForGame),
  };
});
import { deleteDirectorSessionsForGame } from "@/db/system/actions/purge-login-sessions";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { findLoginSession } from "@/db/system/queries/find-login-session";
import { gamesDir } from "@/lib/config";
import { DELETE } from "./route";
import { GET } from "../route";

function del(gameId: string, token?: string) {
  return DELETE(
    apiRequest(`/api/games/${gameId}/delete`, {
      method: "DELETE",
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}

function dbFiles(gameId: string) {
  const file = path.join(gamesDir(), `${gameId}.db`);
  return [file, `${file}-wal`, `${file}-shm`].filter((f) => fs.existsSync(f));
}

describe("DELETE /api/games/[gameId]/delete", () => {
  it("removes the game row, its database files and its director sessions, and tells the game's devices", async () => {
    const { gameId, directorToken } = await createTestGame();
    expect(await findGameById(gameId)).toBeTruthy();
    expect(dbFiles(gameId)).toContain(path.join(gamesDir(), `${gameId}.db`));

    const res = await del(gameId, directorToken);

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, result: {} });
    expect(await findGameById(gameId)).toBeFalsy();
    expect(dbFiles(gameId)).toEqual([]);
    expect(findLoginSession(directorToken)).toBeFalsy();
    // Told once it is gone: the game's screens read it again (and find it
    // gone), and the lobby drops it from its list.
    expect(broadcasts()).toEqual([
      gameChanged(gameId, ["game"]),
      gamesChanged(),
    ]);
    // The game is gone for everyone.
    const after = await GET(
      apiRequest(`/api/games/${gameId}`),
      routeParams({ gameId }),
    );
    expect(after.status).toBe(404);
  });

  it("leaves other games alone", async () => {
    const { gameId, directorToken } = await createTestGame();
    const other = await createTestGame();
    await del(gameId, directorToken);
    expect(await findGameById(other.gameId)).toBeTruthy();
    expect(dbFiles(other.gameId)).not.toEqual([]);
    expect(findLoginSession(other.directorToken)).toBeTruthy();
  });

  it("still reports success when the director sessions cannot be removed", async () => {
    const { gameId, directorToken } = await createTestGame();
    vi.mocked(deleteDirectorSessionsForGame).mockRejectedValueOnce(
      new Error("db locked"),
    );
    const res = await del(gameId, directorToken);
    expect(res.status).toBe(200);
    expect(await findGameById(gameId)).toBeFalsy();
    expect(dbFiles(gameId)).toEqual([]);
  });

  it("returns 401 and deletes nothing without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      const res = await del(gameId, token);
      expect(res.status).toBe(401);
    }
    expect(await findGameById(gameId)).toBeTruthy();
    expect(dbFiles(gameId)).not.toEqual([]);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 409 and deletes nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    await finaliseGame(gameId);
    const res = await del(gameId, directorToken);
    expect(res.status).toBe(409);
    expect(await findGameById(gameId)).toBeTruthy();
    expect(dbFiles(gameId)).not.toEqual([]);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await del("no-such-game", "tok");
    expect(res.status).toBe(404);
    expect(broadcasts()).toEqual([]);
  });
});
