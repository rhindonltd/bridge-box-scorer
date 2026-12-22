import {
  apiRequest,
  createTestGame,
  finalisedGameWithResult,
  routeParams,
  type TestGameDetails,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi, beforeEach } from "vitest";
// Only the network call to BridgeWebs is replaced; the upload service, the
// USEBIO and PBN generators and the credentials storage are real.
vi.mock("@/lib/bridgewebs/client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/bridgewebs/client")>();
  return { ...real, postToBridgewebs: vi.fn() };
});
import { eq, inArray } from "drizzle-orm";
import { postToBridgewebs } from "@/lib/bridgewebs/client";
import { getDb } from "@/db/games";
import { getDb as getGameIndexDb } from "@/db/game-index";
import { games } from "@/db/game-index/schema";
import { getDb as getSystemDb } from "@/db/system";
import { club, settings } from "@/db/system/schema";
import { upsertClub } from "@/db/system/actions/upsert-club";
import {
  BRIDGEWEBS_CLUB_KEY,
  BRIDGEWEBS_PASSWORD_ENC_KEY,
  saveBridgewebsCredentials,
} from "@/db/system/actions/save-bridgewebs-credentials";

import { upsertDeal } from "@/db/games/actions/set-deal";

import { updateTournamentLevel } from "@/db/game-index/actions/update-tournament-level";
import type { Card, Rank } from "@/model/common";
import { POST } from "./route";

const RANKS: Rank[] = "AKQJT98765432".split("") as Rank[];
const hand = (suit: "S" | "H" | "D" | "C") =>
  RANKS.map((r): Card => `${suit}${r}`);

function upload(gameId: string, token?: string) {
  return POST(
    apiRequest(`/api/games/${gameId}/bridgewebs/upload`, {
      method: "POST",
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}

/** A finalised game with one board result and that board's deal. */
async function finalisedGameWithDeal(details: TestGameDetails = {}) {
  const game = await finalisedGameWithResult(details);
  await upsertDeal((await getDb(game.gameId))!, 1, {
    N: hand("S"),
    E: hand("H"),
    S: hand("D"),
    W: hand("C"),
  });
  return game;
}

describe("POST /api/games/[gameId]/bridgewebs/upload", () => {
  beforeEach(async () => {
    vi.mocked(postToBridgewebs).mockReset();
    await upsertClub("Test Bridge Club", "12345");
    await saveBridgewebsCredentials("testclub", "s3cret");
  });

  it("sends the USEBIO results and PBN deals to BridgeWebs and returns its success message", async () => {
    vi.mocked(postToBridgewebs).mockResolvedValue({
      ok: true,
      message: "Upload Successful",
      json: null,
      raw: "message = Upload Successful",
    });
    const { gameId, directorToken } = await finalisedGameWithDeal({
      eventName: "Monday Pairs!",
      eventDate: "2024-11-18",
    });
    const res = await upload(gameId, directorToken);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { ok: true, message: "Upload Successful" },
    });
    expect(postToBridgewebs).toHaveBeenCalledTimes(1);
    const [clubCode, fields] = vi.mocked(postToBridgewebs).mock.calls[0];
    expect(clubCode).toBe("testclub");
    expect(fields).toMatchObject({
      club: "testclub",
      password: "s3cret",
      type: "upload",
      filename: "Monday_Pairs__2024-11-18.xml",
      dealname: "Monday_Pairs__2024-11-18.pbn",
    });
    expect(fields.data).toContain('<USEBIO Version="1.2">');
    expect(fields.data).toContain(
      "<EVENT_DESCRIPTION>Monday Pairs!</EVENT_DESCRIPTION>",
    );
    expect(fields.dealdata).toContain('[Event "Monday Pairs!"]');
    expect(fields).not.toHaveProperty("event_id");
  });

  it("builds the USEBIO file with the level saved on the game", async () => {
    vi.mocked(postToBridgewebs).mockResolvedValue({
      ok: true,
      message: "Upload Successful",
      json: null,
      raw: "",
    });
    const { gameId, directorToken } = await finalisedGameWithDeal();
    await updateTournamentLevel(gameId, "NATIONAL_HEAT");
    await upload(gameId, directorToken);
    const [, fields] = vi.mocked(postToBridgewebs).mock.calls[0];
    expect(fields.data).toContain(
      "<MASTER_POINT_SCALE>National</MASTER_POINT_SCALE>",
    );
  });

  it("attaches the upload to the game's BridgeWebs event when one was chosen", async () => {
    vi.mocked(postToBridgewebs).mockResolvedValue({
      ok: true,
      message: "Upload Successful",
      json: null,
      raw: "",
    });
    const { gameId, directorToken } = await finalisedGameWithDeal();
    await getGameIndexDb()
      .update(games)
      .set({ bridgewebsEventId: "42" })
      .where(eq(games.gameId, gameId));
    await upload(gameId, directorToken);
    const [, fields] = vi.mocked(postToBridgewebs).mock.calls[0];
    expect(fields.event_id).toBe("42");
  });

  it("passes a BridgeWebs error message through (still 200)", async () => {
    vi.mocked(postToBridgewebs).mockResolvedValue({
      ok: false,
      message: "Invalid password",
      json: null,
      raw: "message = Invalid password",
    });
    const { gameId, directorToken } = await finalisedGameWithDeal();
    const res = await upload(gameId, directorToken);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { ok: false, message: "Invalid password" },
    });
  });

  it("returns 401 without the game's director token and sends nothing", async () => {
    const { gameId } = await finalisedGameWithDeal();
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      expect((await upload(gameId, token)).status).toBe(401);
    }
    expect(postToBridgewebs).not.toHaveBeenCalled();
  });

  it("returns 403 until the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await upload(gameId, directorToken);
    expect(res.status).toBe(403);
    expect(postToBridgewebs).not.toHaveBeenCalled();
  });

  it("returns 404 when the game does not exist", async () => {
    expect((await upload("no-such-game", "tok")).status).toBe(404);
    expect(postToBridgewebs).not.toHaveBeenCalled();
  });

  it("returns 400 when club info is not configured", async () => {
    const { gameId, directorToken } = await finalisedGameWithDeal();
    await (await getSystemDb()).delete(club);
    const res = await upload(gameId, directorToken);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: expect.stringContaining("Club info not configured"),
    });
    expect(postToBridgewebs).not.toHaveBeenCalled();
  });

  it("returns 400 when BridgeWebs credentials are not configured", async () => {
    const { gameId, directorToken } = await finalisedGameWithDeal();
    await (
      await getSystemDb()
    )
      .delete(settings)
      .where(
        inArray(settings.settingKey, [
          BRIDGEWEBS_CLUB_KEY,
          BRIDGEWEBS_PASSWORD_ENC_KEY,
        ]),
      );
    const res = await upload(gameId, directorToken);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: expect.stringContaining("BridgeWebs is not configured"),
    });
    expect(postToBridgewebs).not.toHaveBeenCalled();
  });

  it("returns 502 when BridgeWebs cannot be reached", async () => {
    vi.mocked(postToBridgewebs).mockRejectedValue(new Error("network down"));
    const { gameId, directorToken } = await finalisedGameWithDeal();
    const res = await upload(gameId, directorToken);
    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: expect.stringContaining("Could not reach BridgeWebs"),
    });
  });

  it("returns 404 when the game's index row is gone but its database remains", async () => {
    const { gameId, directorToken } = await finalisedGameWithDeal();
    getGameIndexDb().delete(games).where(eq(games.gameId, gameId)).run();
    const res = await upload(gameId, directorToken);
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      error: "Game not found.",
    });
    expect(postToBridgewebs).not.toHaveBeenCalled();
  });
});
