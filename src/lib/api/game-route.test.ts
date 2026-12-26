import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";
import { z } from "zod";

vi.mock("@/db/games", () => ({
  getDb: vi.fn(),
}));
vi.mock("@/lib/log", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  childLogger: () => ({
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { getDb } from "@/db/games";
import { withGameRoute, type GameRouteContext } from "./game-route";

const fakeDb = { marker: "db" } as never;

/**
 * Minimal request: the wrapper only reads `headers.get` (for the correlation
 * id) and `method`.
 */
function req(): never {
  return {
    method: "GET",
    headers: { get: () => null },
  } as never;
}

function ctx(params: Record<string, string | undefined>) {
  return { params: Promise.resolve(params) } as never;
}

describe("withGameRoute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDb).mockReturnValue(fakeDb);
  });

  it("loads the db and forwards a parsed context to the handler", async () => {
    let received: GameRouteContext | null = null;
    const route = withGameRoute(async (c) => {
      received = c;
      return NextResponse.json({ ok: true });
    });

    const res = await route(
      req(),
      ctx({ gameId: "g1", boardNumber: "3", seat: "A1NS" }),
    );

    expect(getDb).toHaveBeenCalledWith("g1");
    expect(received!).toMatchObject({
      gameId: "g1",
      boardNumber: 3,
      seat: "A1NS",
      db: fakeDb,
    });
    await expect(res.json()).resolves.toEqual({ ok: true });
  });

  it("defaults boardNumber and seat to null when absent", async () => {
    let received: GameRouteContext | null = null;
    await withGameRoute(async (c) => {
      received = c;
      return NextResponse.json({ ok: true });
    })(req(), ctx({ gameId: "g1" }));

    expect(received!.boardNumber).toBeNull();
    expect(received!.seat).toBeNull();
  });

  it("returns 400 for an invalid board number", async () => {
    const handler = vi.fn();
    const res = await withGameRoute(handler)(
      req(),
      ctx({ gameId: "g1", boardNumber: "not-a-number" }),
    );

    expect(res.status).toBe(400);
    expect(handler).not.toHaveBeenCalled();
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Invalid board number",
    });
  });

  it("returns 404 when the game db does not exist", async () => {
    vi.mocked(getDb).mockReturnValue(null);
    const handler = vi.fn();

    const res = await withGameRoute(handler)(req(), ctx({ gameId: "ghost" }));

    expect(res.status).toBe(404);
    expect(handler).not.toHaveBeenCalled();
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Game not found",
    });
  });

  it("returns 500 when resolving params/db throws", async () => {
    vi.mocked(getDb).mockImplementation(() => {
      throw new Error("db error");
    });

    const res = await withGameRoute(async () =>
      NextResponse.json({ ok: true }),
    )(req(), ctx({ gameId: "g1" }));

    expect(res.status).toBe(500);
  });

  describe("bodySchema", () => {
    const schema = z.object({ n: z.number() });
    const bodyReq = (json: () => Promise<unknown>): never =>
      ({ method: "POST", headers: { get: () => null }, json }) as never;

    it("passes the parsed body to the handler", async () => {
      let received: GameRouteContext<{ n: number }> | null = null;
      await withGameRoute<{ n: number }>(
        async (c) => {
          received = c;
          return NextResponse.json({ ok: true });
        },
        { bodySchema: schema },
      )(
        bodyReq(async () => ({ n: 2 })),
        ctx({ gameId: "g1" }),
      );
      expect(received!.body).toEqual({ n: 2 });
    });

    it("returns 400 on an invalid body", async () => {
      const handler = vi.fn();
      const res = await withGameRoute<{ n: number }>(handler, {
        bodySchema: schema,
      })(
        bodyReq(async () => ({ n: "x" })),
        ctx({ gameId: "g1" }),
      );
      expect(res.status).toBe(400);
      expect(handler).not.toHaveBeenCalled();
    });

    it("returns 400 for a body that is not JSON", async () => {
      const res = await withGameRoute<{ n: number }>(vi.fn(), {
        bodySchema: schema,
      })(
        bodyReq(async () => {
          throw new Error("bad");
        }),
        ctx({ gameId: "g1" }),
      );
      expect(res.status).toBe(400);
    });
  });
});
