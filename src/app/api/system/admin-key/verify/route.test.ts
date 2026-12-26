import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { setAdminKey, validateAdminToken } from "@/db/system/queries/admin-key";
import { resetSignInAttempts } from "@/lib/security/sign-in-attempts";
import { CLIENT_ADDRESS_HEADER } from "@/lib/net/client-address";
import { SocketEvents } from "@/socket/socket-events";
import { POST } from "./route";
const KEY = "correct1";
let deviceCount = 0;
/** A device address no other test uses, so failures do not carry over. */
function newDevice(): string {
  deviceCount += 1;
  return `10.0.0.${deviceCount}`;
}
function post(body: unknown, device: string = newDevice()) {
  return POST(
    apiRequest("/api/system/admin-key/verify", {
      method: "POST",
      headers: { [CLIENT_ADDRESS_HEADER]: device },
      body,
    }),
  );
}
function alerts() {
  return broadcasts().filter((b) => b.event === SocketEvents.DIRECTOR_ALERT);
}
describe("POST /api/system/admin-key/verify", () => {
  beforeAll(async () => {
    await setAdminKey(KEY);
  });
  beforeEach(() => {
    resetSignInAttempts();
    clearBroadcasts();
  });
  it("mints a working ADMIN session token for the correct key and tells the directors", async () => {
    const res = await post({ key: KEY, originId: "o-1" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      result: { adminToken: string };
    };
    expect(body.success).toBe(true);
    expect(await validateAdminToken(body.result.adminToken)).toBe(true);
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0].payload).toMatchObject({
      kind: "signedIn",
      audience: { kind: "settings" },
      method: "adminKey",
      originId: "o-1",
    });
  });
  it("returns 401 for an incorrect key, mints nothing and sends no alert yet", async () => {
    const res = await post({ key: "wrong-key" });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      success: false,
      error: "Incorrect admin key",
    });
    expect(alerts()).toEqual([]);
  });
  it("returns 400 for a missing key", async () => {
    expect((await post({})).status).toBe(400);
  });
  it("returns 400, not 500, for a body that is not JSON", async () => {
    expect((await post("{not json")).status).toBe(400);
  });
  it("alerts the directors on the third failure and then blocks the device", async () => {
    const device = newDevice();
    expect((await post({ key: "bad-1" }, device)).status).toBe(401);
    expect((await post({ key: "bad-2" }, device)).status).toBe(401);
    expect(alerts()).toEqual([]);
    expect((await post({ key: "bad-3" }, device)).status).toBe(401);
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0].payload).toMatchObject({
      kind: "repeatedFailures",
      audience: { kind: "settings" },
      failures: 3,
    });
    // Blocked, even with the right key.
    const blocked = await post({ key: KEY }, device);
    expect(blocked.status).toBe(429);
    // A different device is not affected.
    expect((await post({ key: KEY })).status).toBe(200);
  });
  it("clears a device's failures when it signs in", async () => {
    const device = newDevice();
    await post({ key: "bad-1" }, device);
    await post({ key: "bad-2" }, device);
    expect((await post({ key: KEY }, device)).status).toBe(200);
    await post({ key: "bad-3" }, device);
    await post({ key: "bad-4" }, device);
    // Only two failures since the success, so no block.
    expect((await post({ key: KEY }, device)).status).toBe(200);
  });
  it("names the seat the device holds in the alert", async () => {
    // A seat is only named in a game that is under way.
    const { gameId, tokens } = await startTestGame();
    const res = await post({
      key: KEY,
      seats: [{ gameId, seat: "A1NS", token: tokens.A1NS }],
      originId: "o-2",
    });
    expect(res.status).toBe(200);
    expect(alerts()[0].payload).toMatchObject({
      seatedAs: [
        {
          eventName: "Test Pairs",
          seatLabel: "Table 1 NS",
          players: "Ann A1NS & Bob A1NS",
        },
      ],
    });
  });
});
