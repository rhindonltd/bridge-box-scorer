import {
  apiRequest,
  createTestGame,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { createLoginSession } from "@/db/system/actions/create-login-session";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { validateDirectorToken } from "@/services/security/validate-director-token";
import { POST } from "./route";

function signOut(gameId: string, token?: string) {
  return POST(
    apiRequest(`/api/games/${gameId}/director/logout`, {
      method: "POST",
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}

describe("POST /api/games/[gameId]/director/logout", () => {
  it("ends this device's director session and leaves other directors signed in", async () => {
    const { gameId, directorToken } = await createTestGame();
    const coDirector = `co-${crypto.randomUUID()}`;
    await createLoginSession({ token: coDirector, gameId, role: "DIRECTOR" });

    const res = await signOut(gameId, directorToken);

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { signedOut: true },
    });
    expect(validateDirectorToken(directorToken, gameId)).toBe(false);
    expect(validateDirectorToken(coDirector, gameId)).toBe(true);
    // The ended session cannot sign out (or do anything) again.
    expect((await signOut(gameId, directorToken)).status).toBe(401);
  });

  it("works on a finalised game", async () => {
    const { gameId, directorToken } = await createTestGame();
    await finaliseGame(gameId);
    expect((await signOut(gameId, directorToken)).status).toBe(200);
    expect(validateDirectorToken(directorToken, gameId)).toBe(false);
  });

  it("returns 401 and ends nothing without the game's director token", async () => {
    const { gameId, directorToken } = await createTestGame();
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      expect((await signOut(gameId, token)).status).toBe(401);
    }
    expect(validateDirectorToken(directorToken, gameId)).toBe(true);
    expect(validateDirectorToken(other.directorToken, other.gameId)).toBe(true);
  });

  it("returns 404 for a game that does not exist", async () => {
    expect((await signOut("no-such-game", "tok")).status).toBe(404);
  });
});
