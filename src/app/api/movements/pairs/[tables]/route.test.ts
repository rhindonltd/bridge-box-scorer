import {
  apiRequest,
  loadMovementCatalog,
  routeParams,
} from "@/db/test/route-fixture";
import { beforeAll, describe, it, expect, vi } from "vitest";
// The real catalogue, which one test makes fail to reach the 500 path.
vi.mock("@/modules/movement-catalog/server", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/modules/movement-catalog/server")>();
  return { ...real, listPairMovements: vi.fn(real.listPairMovements) };
});
import { listPairMovements } from "@/modules/movement-catalog/server";
import { GET } from "./route";

function list(tables: string) {
  return GET(
    apiRequest(`/api/movements/pairs/${tables}`),
    routeParams({ tables }),
  );
}

type Spec = { id: number; name: string; tables: number; rounds: number };

beforeAll(loadMovementCatalog);

describe("GET /api/movements/pairs/[tables]", () => {
  it("lists the stored pair movements that suit the table count", async () => {
    const res = await list("5");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; result: Spec[] };
    expect(body.success).toBe(true);
    expect(body.result.length).toBeGreaterThan(0);
    expect(body.result).toContainEqual(
      expect.objectContaining({
        id: expect.any(Number),
        name: expect.any(String),
        tables: 5,
        boardsPerRound: expect.any(Number),
        rounds: expect.any(Number),
      }),
    );
    expect(body.result.every((m) => m.tables === 5)).toBe(true);
  });

  it("returns an empty list for a table count with no movements", async () => {
    const res = await list("99");
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, result: [] });
  });

  it("returns 400 for an invalid table count", async () => {
    for (const tables of ["0", "-3", "abc", "2.5"]) {
      const res = await list(tables);
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({
        success: false,
        error: "Invalid table count",
      });
    }
  });

  it("returns a generic 500 when the catalogue fails unexpectedly", async () => {
    vi.mocked(listPairMovements).mockRejectedValueOnce(new Error("db down"));
    const res = await list("8");
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
  });
});
