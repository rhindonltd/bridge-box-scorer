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
  return { ...real, getMovementDetail: vi.fn(real.getMovementDetail) };
});
import {
  getMovementDetail,
  listPairMovements,
} from "@/modules/movement-catalog/server";
import { GET } from "./route";

function detail(movementId: string) {
  return GET(
    apiRequest(`/api/movements/detail/${movementId}`),
    routeParams({ movementId }),
  );
}

beforeAll(loadMovementCatalog);

describe("GET /api/movements/detail/[movementId]", () => {
  it("returns a stored movement laid out by table, with board ranges from its boards per round", async () => {
    const [spec] = await listPairMovements(5);
    const res = await detail(String(spec.id));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      result: {
        name: string;
        tables: {
          tableNumber: number;
          rounds: {
            roundNumber: number;
            ns: string;
            ew: string;
            boardStart: number;
            boardEnd: number;
          }[];
        }[];
      };
    };
    expect(body.success).toBe(true);
    expect(body.result.name).toBe(spec.name);
    expect(body.result.tables).toHaveLength(spec.tables);
    expect(body.result.tables[0]).toMatchObject({ tableNumber: 1 });
    const [first] = body.result.tables[0].rounds;
    expect(first).toEqual({
      roundNumber: 1,
      ns: expect.any(String),
      ew: expect.any(String),
      boardStart: 1,
      boardEnd: spec.boardsPerRound,
    });
    expect(body.result.tables[0].rounds).toHaveLength(spec.rounds);
  });

  it("returns 400 for an invalid movement id", async () => {
    for (const id of ["abc", "0", "-1"]) {
      const res = await detail(id);
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({
        success: false,
        error: "Invalid movement ID",
      });
    }
  });

  it("returns 404 when no movement has the id", async () => {
    const res = await detail("999999");
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: "Movement not found",
    });
  });

  it("returns a generic 500 when the catalogue fails unexpectedly", async () => {
    vi.mocked(getMovementDetail).mockRejectedValueOnce(new Error("boom"));
    const res = await detail("1");
    expect(res.status).toBe(500);
  });
});
