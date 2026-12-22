import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/db/system/queries/admin-key", () => ({
  validateAdminToken: vi.fn(),
  setAdminKey: vi.fn(),
}));

import { validateAdminToken, setAdminKey } from "@/db/system/queries/admin-key";
import { POST } from "./route";

function req(body: unknown, token: string | null = "tok") {
  const headers = new Headers({ "content-type": "application/json" });
  if (token) headers.set("x-admin-token", token);
  return new Request("http://localhost/api/system/admin-key", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  }) as never;
}

describe("POST /api/system/admin-key", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(validateAdminToken).mockResolvedValue(true);
  });

  it("updates the admin key for a valid key + token", async () => {
    const res = await POST(req({ key: "secret12" }));
    expect(res.status).toBe(200);
    expect(setAdminKey).toHaveBeenCalledWith("secret12");
  });

  it("returns 400 for a key of 7 characters", async () => {
    const res = await POST(req({ key: "abcdefg" }));
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Admin key must be exactly 8 characters",
    });
    expect(setAdminKey).not.toHaveBeenCalled();
  });
  it("returns 400 for a key of 9 characters", async () => {
    const res = await POST(req({ key: "abcdefghi" }));
    expect(res.status).toBe(400);
    expect(setAdminKey).not.toHaveBeenCalled();
  });

  it("returns 400, not 500, for a body that is not JSON", async () => {
    const res = await POST(
      new Request("http://localhost/api/system/admin-key", {
        method: "POST",
        headers: { "x-admin-token": "tok" },
        body: "{not json",
      }) as never,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Admin key must be exactly 8 characters",
    });
    expect(setAdminKey).not.toHaveBeenCalled();
  });
  it("returns 401 for an invalid admin token", async () => {
    vi.mocked(validateAdminToken).mockResolvedValue(false);
    const res = await POST(req({ key: "secret12" }, null));
    expect(res.status).toBe(401);
    expect(setAdminKey).not.toHaveBeenCalled();
  });
});
