import {
  addPlayedBoard,
  apiRequest,
  createTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";

import { GET } from "./route";
import { getDb } from "@/db/game-index";
import { games } from "@/db/game-index/schema";
import { eq } from "drizzle-orm";

/** Give the game a creation time, which the list orders by. */
async function setCreatedAt(gameId: string, createdAt: string) {
  await getDb()
    .update(games)
    .set({ createdAt })
    .where(eq(games.gameId, gameId));
}

async function listedIds() {
  const res = await GET(apiRequest("/api/games/all"));
  expect(res.status).toBe(200);
  const body = (await res.json()) as {
    success: boolean;
    result: { games: { gameId: string }[] };
  };
  expect(body.success).toBe(true);
  return body.result.games.map((g) => g.gameId);
}

describe("GET /api/games/all", () => {
  it("lists started games that are not finalised, newest first, and nothing else", async () => {
    const draft = await createTestGame();
    const first = await createTestGame();
    const second = await createTestGame();
    const finalised = await createTestGame();
    await setCreatedAt(first.gameId, "2026-01-01 10:00:00");
    await setCreatedAt(second.gameId, "2026-01-01 10:00:05");
    await addPlayedBoard(first.gameId);
    await addPlayedBoard(second.gameId);
    await addPlayedBoard(finalised.gameId);
    await finaliseGame(finalised.gameId);

    const ids = await listedIds();
    expect(ids).toEqual(expect.arrayContaining([first.gameId, second.gameId]));
    expect(ids).not.toContain(draft.gameId);
    expect(ids).not.toContain(finalised.gameId);
    // Most recently created first.
    expect(ids.indexOf(second.gameId)).toBeLessThan(ids.indexOf(first.gameId));
  });
});
