import { apiRequest, createAdminToken } from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { validateAdminToken } from "@/db/system/queries/admin-key";
import { POST } from "./route";
function post(token?: string) {
  return POST(
    apiRequest("/api/system/admin-key/logout", {
      method: "POST",
      headers: token ? { "x-admin-token": token } : {},
    }),
  );
}
describe("POST /api/system/admin-key/logout", () => {
  it("ends the session so the token no longer works", async () => {
    const token = await createAdminToken();
    expect(await validateAdminToken(token)).toBe(true);
    const res = await post(token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      result: { loggedOut: true },
    });
    expect(await validateAdminToken(token)).toBe(false);
    expect((await post(token)).status).toBe(401);
  });
  it("leaves other admin sessions signed in", async () => {
    const mine = await createAdminToken();
    const other = await createAdminToken();
    await post(mine);
    expect(await validateAdminToken(other)).toBe(true);
  });
  it("returns 401 for a token that was never issued", async () => {
    expect((await post("stale")).status).toBe(401);
  });
  it("returns 401 when no token is provided", async () => {
    expect((await post()).status).toBe(401);
  });
});
