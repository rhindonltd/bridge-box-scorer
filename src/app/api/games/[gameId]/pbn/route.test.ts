import {
  apiRequest,
  createTestGame,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect, beforeEach } from "vitest";
import { getDb } from "@/db/games";
import { eq } from "drizzle-orm";
import { getDb as getGameIndexDb } from "@/db/game-index";
import { games } from "@/db/game-index/schema";
import { getDb as getSystemDb } from "@/db/system";
import { club } from "@/db/system/schema";
import { upsertClub } from "@/db/system/actions/upsert-club";
import { upsertDeal } from "@/db/games/actions/set-deal";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import type { Card, Rank } from "@/model/common";
import { GET } from "./route";

const RANKS: Rank[] = [
  "A",
  "K",
  "Q",
  "J",
  "T",
  "9",
  "8",
  "7",
  "6",
  "5",
  "4",
  "3",
  "2",
];
const hand = (suit: "S" | "H" | "D" | "C") =>
  RANKS.map((r): Card => `${suit}${r}`);

function get(gameId: string) {
  return GET(apiRequest(`/api/games/${gameId}/pbn`), routeParams({ gameId }));
}

/** A finalised game with a deal entered for board 1. */
async function finalisedGameWithDeal(details = {}) {
  const { gameId } = await createTestGame(details);
  const db = (await getDb(gameId))!;
  await upsertDeal(
    db,
    1,
    { N: hand("S"), E: hand("H"), S: hand("D"), W: hand("C") },
    "DIRECTOR",
  );
  await finaliseGame(gameId);
  return gameId;
}

describe("GET /api/games/[gameId]/pbn", () => {
  beforeEach(async () => {
    await upsertClub("Test Bridge Club", "12345");
  });

  it("returns a downloadable PBN file of the entered deals, without a director token", async () => {
    const gameId = await finalisedGameWithDeal({
      eventName: "Monday Pairs!",
      eventDate: "2024-11-18",
    });
    const res = await get(gameId);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-pbn");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="Monday_Pairs__2024-11-18.pbn"',
    );
    const pbn = await res.text();
    expect(pbn).toContain('[Event "Monday Pairs!"]');
    expect(pbn).toContain('[Site "Test Bridge Club"]');
    expect(pbn).toContain('[Board "1"]');
    expect(pbn).toContain("AKQJT98765432.");
  });

  it("returns 403 until the game is finalised", async () => {
    const { gameId } = await createTestGame();
    expect((await get(gameId)).status).toBe(403);
  });

  it("returns 404 when the game does not exist", async () => {
    expect((await get("no-such-game")).status).toBe(404);
  });

  it("returns 400 when the club is not configured", async () => {
    const gameId = await finalisedGameWithDeal();
    await (await getSystemDb()).delete(club);
    const res = await get(gameId);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: expect.stringContaining("Club info not configured"),
    });
  });

  it("returns 404 when the game's index row is gone but its database remains", async () => {
    const gameId = await finalisedGameWithDeal();
    getGameIndexDb().delete(games).where(eq(games.gameId, gameId)).run();
    const res = await get(gameId);
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      error: "Game not found.",
    });
  });
});
