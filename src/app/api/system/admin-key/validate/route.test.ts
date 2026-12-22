import {
  apiRequest,
  createAdminToken,
  createTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi, afterEach } from "vitest";
import { ADMIN_IDLE_LIMIT_MS } from "@/model/session-policy";
import { GET } from "./route";
function get(token?: string) {
  return GET(
    apiRequest("/api/system/admin-key/validate", {
      headers: token ? { "x-admin-token": token } : {},
    }),
  );
}
describe("GET /api/system/admin-key/validate", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it("returns success for a live admin session", async () => {
    const res = await get(await createAdminToken());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      result: { valid: true },
    });
  });
  it("returns 401 for a token that was never issued", async () => {
    expect((await get("stale")).status).toBe(401);
  });
  it("returns 401 when no token is provided", async () => {
    expect((await get()).status).toBe(401);
  });
  it("returns 401 for a director's token", async () => {
    const { directorToken } = await createTestGame();
    expect((await get(directorToken)).status).toBe(401);
  });
  it("returns 401 once the session has been idle past the admin limit", async () => {
    const token = await createAdminToken();
    expect((await get(token)).status).toBe(200);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + ADMIN_IDLE_LIMIT_MS + 60_000);
    expect((await get(token)).status).toBe(401);
  });
});
