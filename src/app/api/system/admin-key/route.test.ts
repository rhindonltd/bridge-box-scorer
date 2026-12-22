import { apiRequest, createAdminToken } from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { verifyAdminKey } from "@/db/system/queries/admin-key";
import { POST } from "./route";
function post(body: unknown, token?: string) {
  return POST(
    apiRequest("/api/system/admin-key", {
      method: "POST",
      headers: token ? { "x-admin-token": token } : {},
      body,
    }),
  );
}
const WRONG_LENGTH = {
  success: false,
  error: "Admin key must be exactly 8 characters",
};
describe("POST /api/system/admin-key", () => {
  it("stores the new key, which then verifies and replaces the old one", async () => {
    const token = await createAdminToken();
    expect((await post({ key: "oldkey12" }, token)).status).toBe(200);
    const res = await post({ key: "newkey34" }, token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      result: { message: "Admin key updated." },
    });
    expect(await verifyAdminKey("newkey34")).toBe(true);
    expect(await verifyAdminKey("oldkey12")).toBe(false);
  });
  it("returns 400 for a key of 7 characters and keeps the current key", async () => {
    const token = await createAdminToken();
    await post({ key: "keepthis" }, token);
    const res = await post({ key: "abcdefg" }, token);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual(WRONG_LENGTH);
    expect(await verifyAdminKey("keepthis")).toBe(true);
    expect(await verifyAdminKey("abcdefg")).toBe(false);
  });
  it("returns 400 for a key of 9 characters", async () => {
    const token = await createAdminToken();
    await post({ key: "keepthis" }, token);
    const res = await post({ key: "abcdefghi" }, token);
    expect(res.status).toBe(400);
    expect(await verifyAdminKey("keepthis")).toBe(true);
    expect(await verifyAdminKey("abcdefghi")).toBe(false);
  });
  it("returns 400, not 500, for a body that is not JSON", async () => {
    const token = await createAdminToken();
    const res = await post("{not json", token);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual(WRONG_LENGTH);
  });
  it("returns 401 without an admin token and leaves the key alone", async () => {
    const token = await createAdminToken();
    await post({ key: "keepthis" }, token);
    const res = await post({ key: "hijacked" });
    expect(res.status).toBe(401);
    expect(await verifyAdminKey("keepthis")).toBe(true);
    expect(await verifyAdminKey("hijacked")).toBe(false);
  });
});
