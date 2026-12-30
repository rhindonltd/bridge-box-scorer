import {
  apiRequest,
  createAdminToken,
  createTestGame,
  finalisedGameWithResult,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi, beforeEach } from "vitest";

// Only the calls to the EBU's web service are replaced; the upload service,
// the USEBIO generator, the player check-key folding and the credentials
// storage are real.
vi.mock("@/lib/ebu/client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/ebu/client")>();
  return {
    ...real,
    parseUsebio: vi.fn(),
    checkSessionDate: vi.fn(),
    checkPlayers: vi.fn(),
    submitSession: vi.fn(),
  };
});

import { eq, inArray } from "drizzle-orm";
import {
  checkPlayers,
  checkSessionDate,
  parseUsebio,
  submitSession,
} from "@/lib/ebu/client";

import { getDb as getGameIndexDb } from "@/db/game-index";
import { games } from "@/db/game-index/schema";
import { getDb as getSystemDb } from "@/db/system";
import { club, settings } from "@/db/system/schema";
import { upsertClub } from "@/db/system/actions/upsert-club";
import {
  EBU_NUMBER_KEY,
  EBU_PASSWORD_ENC_KEY,
  saveEbuCredentials,
} from "@/db/system/actions/save-ebu-credentials";

import { updateTournamentLevel } from "@/db/game-index/actions/update-tournament-level";
import { POST as saveEbuSettings } from "@/app/api/system/ebu/route";
import { POST } from "./route";

function upload(gameId: string, token?: string) {
  return POST(
    apiRequest(`/api/games/${gameId}/ebu/upload`, {
      method: "POST",
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}

/** The session the EBU parser hands back: two players to check. */
function parsedSession() {
  return {
    event: {
      players: [
        { ebu: "111", surname: "Adams" },
        { ebu: "222", surname: "Brown" },
      ],
    },
  };
}

describe("POST /api/games/[gameId]/ebu/upload", () => {
  beforeEach(async () => {
    vi.mocked(parseUsebio).mockReset().mockResolvedValue(parsedSession());
    vi.mocked(checkSessionDate)
      .mockReset()
      .mockResolvedValue({ sims: [], duplicates: 0 });
    vi.mocked(checkPlayers)
      .mockReset()
      .mockResolvedValue({
        players: [
          { ebu: "111", surname: "Adams", check: "chk-111" },
          { ebu: "222", surname: "Brown", check: "chk-222" },
        ],
        badEbus: 0,
        mismatches: 0,
      });
    vi.mocked(submitSession)
      .mockReset()
      .mockResolvedValue({ ok: true, sessionId: "S-1", warnings: [] });
    await upsertClub("Test Bridge Club", "12345");
    await saveEbuCredentials("EBU-9", "s3cret");
  });

  it("sends the USEBIO file, folds the player check keys in and submits the session", async () => {
    vi.mocked(submitSession).mockResolvedValue({
      ok: true,
      sessionId: "S-1",
      warnings: ["Late submission"],
    });
    const { gameId, directorToken } = await finalisedGameWithResult({
      eventName: "Monday Pairs!",
      eventDate: "2024-11-18",
    });

    const res = await upload(gameId, directorToken);

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: {
        ok: true,
        message: "Submitted to the EBU (session S-1).",
        sessionId: "S-1",
        advisories: [],
        warnings: ["Late submission"],
      },
    });
    const auth = { ebuNumber: "EBU-9", password: "s3cret" };
    const [parseAuth, xml, filename] = vi.mocked(parseUsebio).mock.calls[0];
    expect(parseAuth).toEqual(auth);
    expect(xml).toContain('<USEBIO Version="1.2">');
    expect(xml).toContain(
      "<EVENT_DESCRIPTION>Monday Pairs!</EVENT_DESCRIPTION>",
    );
    expect(filename).toBe("Monday_Pairs__2024-11-18.xml");
    expect(checkSessionDate).toHaveBeenCalledWith(auth, "20241118");
    expect(checkPlayers).toHaveBeenCalledWith(auth, [
      { ebu: "111", surname: "Adams" },
      { ebu: "222", surname: "Brown" },
    ]);
    expect(submitSession).toHaveBeenCalledWith(auth, {
      event: {
        players: [
          { ebu: "111", surname: "Adams", check: "chk-111" },
          { ebu: "222", surname: "Brown", check: "chk-222" },
        ],
      },
    });
  });

  it("sends what the EBU settings screen saved, keeping the password when only the number changes", async () => {
    const adminToken = await createAdminToken();
    const saveSettings = async (ebuNumber: string, password: string) => {
      const res = await saveEbuSettings(
        apiRequest("/api/system/ebu", {
          method: "POST",
          headers: { "x-admin-token": adminToken },
          body: { clubName: "Test Bridge Club", ebuNumber, password },
        }),
      );
      expect(res.status).toBe(200);
    };
    /** Upload the game and return the login every EBU call used. */
    const uploadedWith = async () => {
      vi.mocked(parseUsebio).mockClear();
      vi.mocked(submitSession).mockClear();
      expect((await upload(gameId, directorToken)).status).toBe(200);
      return [
        vi.mocked(parseUsebio).mock.calls[0][0],
        vi.mocked(submitSession).mock.calls[0][0],
      ];
    };
    const { gameId, directorToken } = await finalisedGameWithResult();

    await saveSettings("111111", "pw-one");
    const first = { ebuNumber: "111111", password: "pw-one" };
    expect(await uploadedWith()).toEqual([first, first]);

    // A blank password on the screen keeps the stored one.
    await saveSettings("222222", "");
    const second = { ebuNumber: "222222", password: "pw-one" };
    expect(await uploadedWith()).toEqual([second, second]);

    await saveSettings("222222", "pw-two");
    const third = { ebuNumber: "222222", password: "pw-two" };
    expect(await uploadedWith()).toEqual([third, third]);
  });

  it("builds the USEBIO file with the level saved on the game", async () => {
    const { gameId, directorToken } = await finalisedGameWithResult();
    await updateTournamentLevel(gameId, "NATIONAL_HEAT");
    await upload(gameId, directorToken);
    const [, xml] = vi.mocked(parseUsebio).mock.calls[0];
    expect(xml).toContain("<MASTER_POINT_SCALE>National</MASTER_POINT_SCALE>");
  });

  it("warns about an earlier session on the date, a Sim Pairs event and unmatched players", async () => {
    vi.mocked(checkSessionDate).mockResolvedValue({
      sims: [{ id: "sim-1", description: "Spring Sim" }],
      duplicates: 2,
    });
    vi.mocked(checkPlayers).mockResolvedValue({
      players: [
        { ebu: "111", surname: "Adams", bad_ebu: 1 },
        { ebu: "222", surname: "Brown", mismatch: 1, found_surname: "Braun" },
      ],
      badEbus: 1,
      mismatches: 1,
    });
    const { gameId, directorToken } = await finalisedGameWithResult();

    const res = await upload(gameId, directorToken);

    const body = (await res.json()) as { result: { advisories: string[] } };
    expect(body.result.advisories).toEqual([
      "The EBU already has 2 session(s) submitted for this date — this may be a duplicate.",
      'A Sim Pairs event ("Spring Sim") is registered for this date.',
      "1 player(s) have an EBU number the EBU does not recognise.",
      "1 player(s) have a surname that does not match their EBU number.",
    ]);
    // Players with no check key are submitted without one.
    expect(vi.mocked(submitSession).mock.calls[0][1]).toEqual(parsedSession());
  });

  it("still submits when the advisory date check fails", async () => {
    vi.mocked(checkSessionDate).mockRejectedValue(new Error("timeout"));
    const { gameId, directorToken } = await finalisedGameWithResult();

    const res = await upload(gameId, directorToken);

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      result: { ok: boolean; advisories: string[] };
    };
    expect(body.result).toMatchObject({ ok: true, advisories: [] });
    expect(submitSession).toHaveBeenCalledTimes(1);
  });

  it("reports the EBU refusing the session (still 200)", async () => {
    vi.mocked(submitSession).mockResolvedValue({
      ok: false,
      failure: "Session already exists",
      warnings: ["Check the date"],
    });
    const { gameId, directorToken } = await finalisedGameWithResult();

    const res = await upload(gameId, directorToken);

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: {
        ok: false,
        message: "Session already exists",
        advisories: [],
        warnings: ["Check the date"],
      },
    });
  });

  it("returns 502 when the EBU cannot be reached", async () => {
    vi.mocked(parseUsebio).mockRejectedValue(new Error("network down"));
    const { gameId, directorToken } = await finalisedGameWithResult();

    const res = await upload(gameId, directorToken);

    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: expect.stringContaining("Could not reach the EBU"),
    });
    expect(submitSession).not.toHaveBeenCalled();
  });

  it("returns 400 when club info is not configured", async () => {
    const { gameId, directorToken } = await finalisedGameWithResult();
    await (await getSystemDb()).delete(club);

    const res = await upload(gameId, directorToken);

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: expect.stringContaining("Club info not configured"),
    });
    expect(parseUsebio).not.toHaveBeenCalled();
  });

  it("returns 400 when EBU credentials are not configured", async () => {
    const { gameId, directorToken } = await finalisedGameWithResult();
    await (
      await getSystemDb()
    )
      .delete(settings)
      .where(
        inArray(settings.settingKey, [EBU_NUMBER_KEY, EBU_PASSWORD_ENC_KEY]),
      );

    const res = await upload(gameId, directorToken);

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: expect.stringContaining("EBU is not configured"),
    });
    expect(parseUsebio).not.toHaveBeenCalled();
  });

  it("returns 403 until the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    expect((await upload(gameId, directorToken)).status).toBe(403);
    expect(parseUsebio).not.toHaveBeenCalled();
  });

  it("returns 401 without the game's director token and sends nothing", async () => {
    const { gameId } = await finalisedGameWithResult();
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      expect((await upload(gameId, token)).status).toBe(401);
    }
    expect(parseUsebio).not.toHaveBeenCalled();
  });

  it("returns 404 when the game does not exist", async () => {
    expect((await upload("no-such-game", "tok")).status).toBe(404);
  });

  it("returns 404 when the game's index row is gone but its database remains", async () => {
    const { gameId, directorToken } = await finalisedGameWithResult();
    getGameIndexDb().delete(games).where(eq(games.gameId, gameId)).run();
    const res = await upload(gameId, directorToken);
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      error: "Game not found.",
    });
    expect(submitSession).not.toHaveBeenCalled();
  });
});
