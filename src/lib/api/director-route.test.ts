import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";
import { z } from "zod";

vi.mock("@/db/games", () => ({
  getDb: vi.fn(),
}));

vi.mock("@/db/game-index/queries/is-game-finalised", () => ({
  isGameFinalised: vi.fn(),
}));
vi.mock("@/services/security/validate-director-token", () => ({
  validateDirectorToken: vi.fn(),
}));

import { getDb } from "@/db/games";
import { validateDirectorToken } from "@/services/security/validate-director-token";
import { isGameFinalised } from "@/db/game-index/queries/is-game-finalised";
import { withDirectorEditRoute, withDirectorRoute } from "./director-route";
import type { GameRouteContext } from "@/lib/api/game-route";

const fakeDb = { marker: "db" } as never;

/** A request whose only credential source is the `x-director-token` header. */
function makeReq(headerToken: string | null = null): any {
  return {
    headers: {
      get: (name: string) => (name === "x-director-token" ? headerToken : null),
    },
    // A body must never be read now; fail loudly if a handler tries.
    json: vi.fn(async () => {
      throw new Error("body should not be parsed");
    }),
  };
}

function ctx(params: Record<string, string | undefined>) {
  return { params: Promise.resolve(params) } as never;
}

describe("withDirectorRoute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDb).mockResolvedValue(fakeDb);
    vi.mocked(validateDirectorToken).mockReturnValue(true);
  });

  it("authorises using the x-director-token header and never reads the body", async () => {
    const handler = vi.fn(async (_context: GameRouteContext) =>
      NextResponse.json({ ok: true }),
    );
    const req = makeReq("tok");

    const res = await withDirectorRoute(handler)(req, ctx({ gameId: "g1" }));

    expect(validateDirectorToken).toHaveBeenCalledWith("tok", "g1");
    expect(req.json).not.toHaveBeenCalled();
    expect(handler).toHaveBeenCalledOnce();
    // With no bodySchema the body is never parsed: `body` is present on the
    // context but undefined, and req.json() (asserted above) is not called.
    expect(handler.mock.calls[0][0].body).toBeUndefined();
    await expect(res.json()).resolves.toEqual({ ok: true });
  });

  it("returns 401 when the header token is missing", async () => {
    vi.mocked(validateDirectorToken).mockReturnValue(false);
    const handler = vi.fn();

    const res = await withDirectorRoute(handler)(
      makeReq(null),
      ctx({ gameId: "g1" }),
    );

    expect(validateDirectorToken).toHaveBeenCalledWith(null, "g1");
    expect(res.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Unauthorized",
    });
  });

  it("returns 401 when the header token is invalid for the game", async () => {
    vi.mocked(validateDirectorToken).mockReturnValue(false);
    const handler = vi.fn();

    const res = await withDirectorRoute(handler)(
      makeReq("wrong"),
      ctx({ gameId: "g1" }),
    );

    expect(res.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });

  it("returns 404 (from the underlying game route) when the game is missing", async () => {
    vi.mocked(getDb).mockResolvedValue(null);

    const res = await withDirectorRoute(async () => NextResponse.json({}))(
      makeReq("tok"),
      ctx({ gameId: "ghost" }),
    );

    expect(res.status).toBe(404);
  });

  describe("bodySchema", () => {
    const schema = z.object({ n: z.number() });
    const bodyReq = (json: () => Promise<unknown>) => ({
      ...makeReq("tok"),
      json: vi.fn(json),
    });

    it("parses the body after auth and passes it to the handler", async () => {
      const handler = vi.fn(async (_c: GameRouteContext<{ n: number }>) =>
        NextResponse.json({ ok: true }),
      );
      await withDirectorRoute(handler, { bodySchema: schema })(
        bodyReq(async () => ({ n: 4 })),
        ctx({ gameId: "g1" }),
      );
      expect(handler.mock.calls[0][0].body).toEqual({ n: 4 });
    });

    it("returns 400 when the body fails validation", async () => {
      const handler = vi.fn();
      const res = await withDirectorRoute(handler, { bodySchema: schema })(
        bodyReq(async () => ({ n: "x" })),
        ctx({ gameId: "g1" }),
      );
      expect(res.status).toBe(400);
      expect(handler).not.toHaveBeenCalled();
    });

    it("treats a non-JSON body as an empty object (then fails validation)", async () => {
      const res = await withDirectorRoute(vi.fn(), { bodySchema: schema })(
        bodyReq(async () => {
          throw new Error("not json");
        }),
        ctx({ gameId: "g1" }),
      );
      expect(res.status).toBe(400);
    });

    it("still returns 401 before parsing a bad body", async () => {
      vi.mocked(validateDirectorToken).mockReturnValue(false);
      const r = bodyReq(async () => ({}));
      const res = await withDirectorRoute(vi.fn(), { bodySchema: schema })(
        r,
        ctx({ gameId: "g1" }),
      );
      expect(res.status).toBe(401);
    });
  });
});

describe("withDirectorEditRoute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDb).mockResolvedValue(fakeDb);
    vi.mocked(validateDirectorToken).mockReturnValue(true);
    vi.mocked(isGameFinalised).mockResolvedValue(false);
  });

  it("runs the handler for an open game", async () => {
    const handler = vi.fn(async () => NextResponse.json({ ok: true }));
    const res = await withDirectorEditRoute(handler)(
      makeReq("tok"),
      ctx({ gameId: "g1" }),
    );
    expect(handler).toHaveBeenCalledOnce();
    expect(res.status).toBe(200);
  });

  it("returns 409 and skips the handler for a finalised game", async () => {
    vi.mocked(isGameFinalised).mockResolvedValue(true);
    const handler = vi.fn(async () => NextResponse.json({ ok: true }));
    const res = await withDirectorEditRoute(handler)(
      makeReq("tok"),
      ctx({ gameId: "g1" }),
    );
    expect(handler).not.toHaveBeenCalled();
    expect(res.status).toBe(409);
  });

  it("still rejects an unauthorised caller with 401 first", async () => {
    vi.mocked(validateDirectorToken).mockReturnValue(false);
    vi.mocked(isGameFinalised).mockResolvedValue(true);
    const res = await withDirectorEditRoute(vi.fn())(
      makeReq("bad"),
      ctx({ gameId: "g1" }),
    );
    expect(res.status).toBe(401);
  });
});
