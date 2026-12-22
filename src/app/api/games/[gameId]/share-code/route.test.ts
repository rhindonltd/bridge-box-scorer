import {
  apiRequest,
  broadcasts,
  createTestGame,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real action, which one test makes fail to reach the 500 path.
vi.mock("@/db/system/actions/create-share-code", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/system/actions/create-share-code")
    >();
  return { createShareCode: vi.fn(real.createShareCode) };
});
import { createShareCode } from "@/db/system/actions/create-share-code";
import { getDb } from "@/db/system";
import { shareCodes } from "@/db/system/schema";
import { eq } from "drizzle-orm";
import { POST } from "./route";

function post(gameId: string, token?: string) {
  return POST(
    apiRequest(`/api/games/${gameId}/share-code`, {
      method: "POST",
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}

async function storedCodes(gameId: string) {
  const db = await getDb();
  return db.select().from(shareCodes).where(eq(shareCodes.gameId, gameId));
}

describe("POST /api/games/[gameId]/share-code", () => {
  it("mints a single-use code for the game and stores it", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await post(gameId, directorToken);
    expect(res.status).toBe(200);
    const { result } = (await res.json()) as { result: { code: string } };
    expect(result.code).toMatch(/^[A-Z0-9]{6}$/);
    const stored = await storedCodes(gameId);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      code: result.code,
      gameId,
      used: 0,
    });
    expect(new Date(stored[0].expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(broadcasts()).toEqual([]);
  });

  it("returns 401 and mints nothing without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      const res = await post(gameId, token);
      expect(res.status).toBe(401);
    }
    expect(await storedCodes(gameId)).toEqual([]);
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await post("no-such-game", "tok");
    expect(res.status).toBe(404);
  });

  it("returns a generic 500 when minting the code fails unexpectedly", async () => {
    const { gameId, directorToken } = await createTestGame();
    vi.mocked(createShareCode).mockRejectedValueOnce(new Error("DB error"));
    const res = await post(gameId, directorToken);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(await storedCodes(gameId)).toEqual([]);
  });
});
