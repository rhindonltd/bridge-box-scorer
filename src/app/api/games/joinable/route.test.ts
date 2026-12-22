import {
  addPlayedBoard,
  apiRequest,
  createTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { localDateOnly } from "@/model/event-date";

import { GET } from "./route";

async function listedIds() {
  const res = await GET(apiRequest("/api/games/joinable"));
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

describe("GET /api/games/joinable", () => {
  it("lists open games dated today or later, whether or not they have started", async () => {
    const draft = await createTestGame({ eventDate: daysFromToday(0) });
    const started = await createTestGame({ eventDate: daysFromToday(0) });
    await addPlayedBoard(started.gameId);
    const future = await createTestGame({ eventDate: daysFromToday(2) });

    expect(await listedIds()).toEqual(
      expect.arrayContaining([draft.gameId, started.gameId, future.gameId]),
    );
  });

  it("leaves out finalised games, completed games and games from earlier days", async () => {
    const finalised = await createTestGame({ eventDate: daysFromToday(0) });
    await finaliseGame(finalised.gameId);
    const completed = await createTestGame({ eventDate: daysFromToday(0) });
    await addPlayedBoard(completed.gameId, "3NTN=");
    const past = await createTestGame({ eventDate: daysFromToday(-1) });

    const ids = await listedIds();
    expect(ids).not.toContain(finalised.gameId);
    expect(ids).not.toContain(completed.gameId);
    expect(ids).not.toContain(past.gameId);
  });
});
