import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";
import { z } from "zod";

vi.mock("@/db/system/queries/admin-key", () => ({
  validateAdminToken: vi.fn(),
}));

import { validateAdminToken } from "@/db/system/queries/admin-key";
import { withAdminRoute } from "./admin-route";

function makeReq(token: string | null): any {
  return {
    headers: { get: (h: string) => (h === "x-admin-token" ? token : null) },
  };
}

describe("withAdminRoute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("invokes the handler when the admin token is valid", async () => {
    vi.mocked(validateAdminToken).mockReturnValue(true);
    const handler = vi.fn(async () => NextResponse.json({ ok: true }));

    const res = await withAdminRoute(handler)(makeReq("good-token"));

    expect(validateAdminToken).toHaveBeenCalledWith("good-token");
    expect(handler).toHaveBeenCalledOnce();
    await expect(res.json()).resolves.toEqual({ ok: true });
  });

  it("returns 401 when the admin token is invalid", async () => {
    vi.mocked(validateAdminToken).mockReturnValue(false);
    const handler = vi.fn();

    const res = await withAdminRoute(handler)(makeReq("bad"));

    expect(res.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Unauthorized",
    });
  });

  it("returns 500 when validation throws", async () => {
    vi.mocked(validateAdminToken).mockImplementation(() => {
      throw new Error("db down");
    });

    const res = await withAdminRoute(async () =>
      NextResponse.json({ ok: true }),
    )(makeReq("x"));

    expect(res.status).toBe(500);
  });
});

describe("withAdminRoute bodySchema", () => {
  const schema = z.object({ name: z.string() });
  const reqWithBody = (raw: string): any => ({
    headers: { get: (h: string) => (h === "x-admin-token" ? "tok" : null) },
    json: () => Promise.resolve().then(() => JSON.parse(raw)),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(validateAdminToken).mockReturnValue(true);
  });

  it("hands the handler the parsed body", async () => {
    const handler = vi.fn(async () => NextResponse.json({ ok: true }));
    await withAdminRoute(handler, { bodySchema: schema })(
      reqWithBody('{"name":"x"}'),
    );
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ body: { name: "x" } }),
    );
  });

  it("answers 400 for a body that fails the schema or is not JSON", async () => {
    const handler = vi.fn();
    for (const raw of ["{}", "{not json"]) {
      const res = await withAdminRoute(handler, { bodySchema: schema })(
        reqWithBody(raw),
      );
      expect(res.status).toBe(400);
    }
    expect(handler).not.toHaveBeenCalled();
  });

  it("answers 401, not 400, to an unauthorised caller with a bad body", async () => {
    vi.mocked(validateAdminToken).mockReturnValue(false);
    const res = await withAdminRoute(vi.fn(), { bodySchema: schema })(
      reqWithBody("{not json"),
    );
    expect(res.status).toBe(401);
  });
});
