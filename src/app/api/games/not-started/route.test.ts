import {
  addPlayedBoard,
  apiRequest,
  createTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { localDateOnly } from "@/model/event-date";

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
  const res = await GET(apiRequest("/api/games/not-started"));
  expect(res.status).toBe(200);
  const body = (await res.json()) as {
    success: boolean;
    result: { games: { gameId: string }[] };
  };
  expect(body.success).toBe(true);
  return body.result.games.map((g) => g.gameId);
}

function daysFromToday(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDateOnly(date);
}

describe("GET /api/games/not-started", () => {
  it("lists open games that have not started, dated today or later, newest first", async () => {
    const today = await createTestGame({ eventDate: daysFromToday(0) });
    const future = await createTestGame({ eventDate: daysFromToday(3) });

    await setCreatedAt(today.gameId, "2026-01-01 10:00:00");
    await setCreatedAt(future.gameId, "2026-01-01 10:00:05");

    const ids = await listedIds();
    expect(ids).toEqual(expect.arrayContaining([today.gameId, future.gameId]));
    expect(ids.indexOf(future.gameId)).toBeLessThan(ids.indexOf(today.gameId));
  });

  it("leaves out started games, finalised games and drafts from earlier days", async () => {
    const started = await createTestGame({ eventDate: daysFromToday(0) });
    await addPlayedBoard(started.gameId);
    const finalised = await createTestGame({ eventDate: daysFromToday(0) });
    await finaliseGame(finalised.gameId);
    const past = await createTestGame({ eventDate: daysFromToday(-1) });

    const ids = await listedIds();
    expect(ids).not.toContain(started.gameId);
    expect(ids).not.toContain(finalised.gameId);
    expect(ids).not.toContain(past.gameId);
  });
});
