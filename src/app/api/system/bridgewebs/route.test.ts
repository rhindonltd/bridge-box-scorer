import {
  apiRequest,
  createAdminToken,
  createTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { getBridgewebsCredentials } from "@/db/system/queries/bridgewebs-credentials";
import { findSetting } from "@/db/system/queries/settings";
import { GET, POST } from "./route";
function post(body: unknown, token?: string) {
  return POST(
    apiRequest("/api/system/bridgewebs", {
      method: "POST",
      headers: token ? { "x-admin-token": token } : {},
      body,
    }),
  );
}
async function status() {
  const res = await GET(apiRequest("/api/system/bridgewebs"));
  return (await res.json()) as {
    success: boolean;
    result: { configured: boolean; club: string | null };
  };
}
// The tests share one system database, so they run in order and each one
// states the saved credentials it relies on.
describe("/api/system/bridgewebs", () => {
  it("GET reports nothing configured before anything is saved", async () => {
    expect(await status()).toEqual({
      success: true,
      result: { configured: false, club: null },
    });
  });
  it("POST with a club and password saves both, and GET reports it without the password", async () => {
    const token = await createAdminToken();
    const res = await post({ club: "myclub", password: "secret" }, token);
    expect(res.status).toBe(200);
    const body = await status();
    expect(body).toEqual({
      success: true,
      result: { configured: true, club: "myclub" },
    });
    expect(JSON.stringify(body)).not.toContain("secret");
    expect(await getBridgewebsCredentials()).toEqual({
      club: "myclub",
      password: "secret",
    });
    // The stored value is encrypted, not the plain password.
    const stored = await findSetting("bridgewebs_password_enc");
    expect(stored).not.toBeNull();
    expect(stored).not.toContain("secret");
  });
  it("POST with a blank password updates only the club code", async () => {
    const token = await createAdminToken();
    await post({ club: "myclub", password: "secret" }, token);
    const res = await post({ club: "newclub", password: "" }, token);
    expect(res.status).toBe(200);
    expect(await getBridgewebsCredentials()).toEqual({
      club: "newclub",
      password: "secret",
    });
  });
  it("POST rejects a club of only spaces", async () => {
    const token = await createAdminToken();
    await post({ club: "keepclub", password: "secret" }, token);
    const res = await post({ club: "   ", password: "x" }, token);
    expect(res.status).toBe(400);
    expect((await status()).result.club).toBe("keepclub");
  });
  it("POST returns 400 for a missing club and saves nothing", async () => {
    const token = await createAdminToken();
    await post({ club: "keepclub", password: "secret" }, token);
    const res = await post({ password: "other" }, token);
    expect(res.status).toBe(400);
    expect(await getBridgewebsCredentials()).toEqual({
      club: "keepclub",
      password: "secret",
    });
  });
  it("POST returns 400, not 500, for a body that is not JSON", async () => {
    const token = await createAdminToken();
    expect((await post("{not json", token)).status).toBe(400);
  });
  it("POST returns 401 without an admin token and saves nothing", async () => {
    const before = await status();
    const res = await post({ club: "intruder", password: "secret" });
    expect(res.status).toBe(401);
    expect(await status()).toEqual(before);
  });
  it("POST returns 401 for a director's token", async () => {
    const { directorToken } = await createTestGame();
    const res = await post({ club: "x", password: "y" }, directorToken);
    expect(res.status).toBe(401);
  });
});
