import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  createTestGame,
  routeParams,
  seatPair,
} from "@/db/test/route-fixture";
import { beforeEach, describe, it, expect, vi } from "vitest";
// The real lookup, which one test makes fail to reach the 500 path.
vi.mock("@/db/system/queries/validate-share-code", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/system/queries/validate-share-code")
    >();
  return { validateAndClaimShareCode: vi.fn(real.validateAndClaimShareCode) };
});
import { validateAndClaimShareCode } from "@/db/system/queries/validate-share-code";
import { getDb } from "@/db/system";
import { shareCodes } from "@/db/system/schema";
import { createShareCode } from "@/db/system/actions/create-share-code";
import { setAdminKey } from "@/db/system/queries/admin-key";
import { resetSignInAttempts } from "@/lib/security/sign-in-attempts";
import { CLIENT_ADDRESS_HEADER } from "@/lib/net/client-address";
import { NOT_SHARE_CODE_OR_ADMIN_KEY } from "@/lib/director-claim-messages";
import { DirectorRooms } from "@/socket/rooms";
import { POST } from "./route";
import { POST as addSection } from "../../games/[gameId]/sections/route";

const ADMIN_KEY = "Admin-Key-1";

let nextDevice = 0;
/** A device address no other test uses, so failure counts never mix. */
function newDevice(): string {
  nextDevice += 1;
  return `192.168.4.${nextDevice}`;
}

function claim(body: unknown, device = newDevice()) {
  return POST(
    apiRequest("/api/director-codes/claim", {
      method: "POST",
      headers: { [CLIENT_ADDRESS_HEADER]: device },
      body,
    }),
  );
}

/** Whether the token is a director session for the game. */
async function directs(gameId: string, token: string): Promise<boolean> {
  const res = await addSection(
    apiRequest(`/api/games/${gameId}/sections`, {
      method: "POST",
      headers: { "x-director-token": token },
      body: { section: "Z", tables: 1 },
    }),
    routeParams({ gameId }),
  );
  return res.status === 200;
}

function alerts() {
  return broadcasts().filter((b) => b.event === "director:alert");
}

type Claimed = { result: { directorToken: string; gameId: string } };

beforeEach(async () => {
  resetSignInAttempts();
  await setAdminKey(ADMIN_KEY);
});

describe("POST /api/director-codes/claim", () => {
  describe("with a share code", () => {
    it("claims it, makes the caller a director and tells the game's other directors", async () => {
      const { gameId } = await createTestGame({ eventName: "Club Night" });
      const code = await createShareCode(gameId);
      clearBroadcasts();

      const res = await claim({ code, gameId, originId: "origin-1" });
      expect(res.status).toBe(200);
      const { result } = (await res.json()) as Claimed;
      expect(result.gameId).toBe(gameId);
      expect(await directs(gameId, result.directorToken)).toBe(true);

      expect(alerts()).toEqual([
        {
          room: DirectorRooms.game(gameId),
          event: "director:alert",
          payload: expect.objectContaining({
            kind: "signedIn",
            method: "shareCode",
            originId: "origin-1",
            audience: { kind: "game", gameId, eventName: "Club Night" },
            seatedAs: [],
          }),
        },
      ]);
    });

    it("accepts the code in lower case", async () => {
      const { gameId } = await createTestGame();
      const code = await createShareCode(gameId);
      const res = await claim({ code: code.toLowerCase(), gameId });
      expect(res.status).toBe(200);
    });

    it("grants the game the share code names, not the one requested", async () => {
      const named = await createTestGame();
      const requested = await createTestGame();
      const code = await createShareCode(named.gameId);

      const res = await claim({ code, gameId: requested.gameId });
      const { result } = (await res.json()) as Claimed;
      expect(result.gameId).toBe(named.gameId);
      expect(await directs(named.gameId, result.directorToken)).toBe(true);
      expect(await directs(requested.gameId, result.directorToken)).toBe(false);
    });

    it("works only once", async () => {
      const { gameId } = await createTestGame();
      const code = await createShareCode(gameId);
      expect((await claim({ code, gameId })).status).toBe(200);

      const again = await claim({ code, gameId });
      expect(again.status).toBe(400);
      await expect(again.json()).resolves.toEqual({
        success: false,
        error: "Code has already been used",
      });
    });

    it("keeps a share code's own reason (here, expired) and issues no token", async () => {
      const { gameId } = await createTestGame();
      const db = await getDb();
      await db.insert(shareCodes).values({
        code: "OLDCOD",
        gameId,
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
        used: 0,
      });
      clearBroadcasts();

      const res = await claim({ code: "OLDCOD", gameId });
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toEqual({
        success: false,
        error: "Code has expired",
      });
      expect(alerts()).toEqual([]);
    });

    it("says an unknown code is neither a share code nor the admin key", async () => {
      const { gameId } = await createTestGame();
      const res = await claim({ code: "WRONG1", gameId });
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toEqual({
        success: false,
        error: NOT_SHARE_CODE_OR_ADMIN_KEY,
      });
    });
  });

  describe("with the admin key", () => {
    it("makes the caller a director of the requested game, checking the key as typed", async () => {
      const { gameId } = await createTestGame({ eventName: "Admin Night" });
      clearBroadcasts();

      const res = await claim({ code: ADMIN_KEY, gameId });
      expect(res.status).toBe(200);
      const { result } = (await res.json()) as Claimed;
      expect(result.gameId).toBe(gameId);
      expect(await directs(gameId, result.directorToken)).toBe(true);
      expect(alerts()).toEqual([
        expect.objectContaining({
          room: DirectorRooms.game(gameId),
          payload: expect.objectContaining({
            kind: "signedIn",
            method: "adminKey",
          }),
        }),
      ]);

      // The key is case sensitive.
      const wrongCase = await claim({ code: ADMIN_KEY.toLowerCase(), gameId });
      expect(wrongCase.status).toBe(400);
    });

    it("rejects a game that doesn't exist", async () => {
      const res = await claim({ code: ADMIN_KEY, gameId: "no-such-game" });
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toEqual({
        success: false,
        error: "Game not found",
      });
    });
  });

  describe("repeated failures", () => {
    it("alerts the game's directors on the third failure from a device and then blocks it", async () => {
      const { gameId } = await createTestGame({ eventName: "Guarded" });
      const device = newDevice();
      clearBroadcasts();

      for (let i = 0; i < 3; i++) {
        const res = await claim({ code: `BAD00${i}`, gameId }, device);
        expect(res.status).toBe(400);
      }
      expect(alerts()).toEqual([
        expect.objectContaining({
          room: DirectorRooms.game(gameId),
          payload: expect.objectContaining({
            kind: "repeatedFailures",
            failures: 3,
            blockedMinutes: 5,
          }),
        }),
      ]);

      // Even the right code is refused while the device is blocked.
      const code = await createShareCode(gameId);
      const blocked = await claim({ code, gameId }, device);
      expect(blocked.status).toBe(429);
      await expect(blocked.json()).resolves.toMatchObject({
        success: false,
        error: expect.stringContaining("Too many attempts"),
      });

      // Another device is not affected, and the code was not used up.
      expect((await claim({ code, gameId })).status).toBe(200);
    });

    it("clears a device's failures after a success", async () => {
      const { gameId } = await createTestGame();
      const device = newDevice();
      await claim({ code: "BAD001", gameId }, device);
      await claim({ code: "BAD002", gameId }, device);
      const code = await createShareCode(gameId);
      expect((await claim({ code, gameId }, device)).status).toBe(200);

      clearBroadcasts();
      await claim({ code: "BAD003", gameId }, device);
      await claim({ code: "BAD004", gameId }, device);
      expect(alerts()).toEqual([]);
    });
  });

  it("does not name a held seat in the alert while its game has not started", async () => {
    const { gameId } = await createTestGame();
    const seat = await seatPair(gameId, "A1NS");
    const code = await createShareCode(gameId);
    clearBroadcasts();

    const res = await claim({
      code,
      gameId,
      seats: [{ gameId, seat: seat.seat, token: seat.token }],
    });
    expect(res.status).toBe(200);
    // The game has not started, so the seat does not identify anyone yet.
    expect(alerts()[0].payload).toMatchObject({ seatedAs: [] });
  });

  it("returns 400 for an invalid payload and does not count it as a failure", async () => {
    const device = newDevice();
    clearBroadcasts();
    expect((await claim({}, device)).status).toBe(400);
    expect((await claim({ code: "K7M2PX" }, device)).status).toBe(400);
    expect((await claim("not json", device)).status).toBe(400);
    expect(alerts()).toEqual([]);

    // Three bad payloads did not block the device.
    const { gameId } = await createTestGame();
    const code = await createShareCode(gameId);
    expect((await claim({ code, gameId }, device)).status).toBe(200);
  });

  it("returns a generic 500, without counting a failure, when the lookup breaks", async () => {
    const { gameId } = await createTestGame();
    const device = newDevice();
    vi.mocked(validateAndClaimShareCode).mockRejectedValueOnce(new Error("db"));
    const res = await claim({ code: "K7M2PX", gameId }, device);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    // Two more failures do not reach the limit of three.
    await claim({ code: "BAD001", gameId }, device);
    await claim({ code: "BAD002", gameId }, device);
    expect(alerts()).toEqual([]);
  });
});
