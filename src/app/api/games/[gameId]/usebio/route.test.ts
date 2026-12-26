import {
  apiRequest,
  createTestGame,
  finalisedGameWithResult,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect, beforeEach } from "vitest";

import { eq } from "drizzle-orm";
import { getDb as getGameIndexDb } from "@/db/game-index";
import { games } from "@/db/game-index/schema";
import { getDb as getSystemDb } from "@/db/system";
import { club } from "@/db/system/schema";
import { upsertClub } from "@/db/system/actions/upsert-club";

import { updateTournamentLevel } from "@/db/game-index/actions/update-tournament-level";
import { GET } from "./route";

/** Ask for the file as the game's director (or with no token). */
function get(gameId: string, directorToken?: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/usebio`, {
      headers: directorToken ? { "x-director-token": directorToken } : {},
    }),
    routeParams({ gameId }),
  );
}

describe("GET /api/games/[gameId]/usebio", () => {
  beforeEach(async () => {
    await upsertClub("Test Bridge Club", "12345");
  });

  it("returns downloadable USEBIO XML for a finalised game to its director", async () => {
    const { gameId, directorToken } = await finalisedGameWithResult({
      eventName: "Monday Pairs!",
      eventDate: "2024-11-18",
    });
    const res = await get(gameId, directorToken);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="Monday_Pairs__2024-11-18.xml"',
    );
    const xml = await res.text();
    expect(xml).toContain('<USEBIO Version="1.2">');
    expect(xml).toContain("<CLUB_NAME>Test Bridge Club</CLUB_NAME>");
    expect(xml).toContain(
      "<EVENT_DESCRIPTION>Monday Pairs!</EVENT_DESCRIPTION>",
    );
    expect(xml).toContain("<PLAYER_NAME>Ann A1NS</PLAYER_NAME>");
    expect(xml).toContain("<BOARD_NUMBER>1</BOARD_NUMBER>");
  });

  it("uses the tournament level saved on the game", async () => {
    const { gameId, directorToken } = await finalisedGameWithResult();
    await updateTournamentLevel(gameId, "NATIONAL_HEAT");
    const xml = await (await get(gameId, directorToken)).text();
    expect(xml).toContain("<MASTER_POINT_SCALE>National</MASTER_POINT_SCALE>");
    expect(xml).toContain("<P2P_CHARGE_RATE>30</P2P_CHARGE_RATE>");
  });

  it("uses the club level for a game whose level was never changed", async () => {
    const { gameId, directorToken } = await finalisedGameWithResult();
    const xml = await (await get(gameId, directorToken)).text();
    expect(xml).toContain("<MASTER_POINT_SCALE>Club</MASTER_POINT_SCALE>");
    expect(xml).toContain("<P2P_CHARGE_RATE>10</P2P_CHARGE_RATE>");
  });

  it("refuses a device that is not the game's director", async () => {
    const { gameId } = await finalisedGameWithResult();
    expect((await get(gameId)).status).toBe(401);
    expect((await get(gameId, "not-a-director-token")).status).toBe(401);
  });
  it("returns 403 until the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    expect((await get(gameId, directorToken)).status).toBe(403);
  });

  it("returns 404 when the game does not exist", async () => {
    expect((await get("no-such-game")).status).toBe(404);
  });

  it("returns 400 when the club is not configured", async () => {
    const { gameId, directorToken } = await finalisedGameWithResult();
    await (await getSystemDb()).delete(club);
    const res = await get(gameId, directorToken);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: expect.stringContaining("Club info not configured"),
    });
  });

  it("returns 404 when the game's index row is gone but its database remains", async () => {
    const { gameId, directorToken } = await finalisedGameWithResult();
    getGameIndexDb().delete(games).where(eq(games.gameId, gameId)).run();
    const res = await get(gameId, directorToken);
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      error: "Game not found.",
    });
  });
});
