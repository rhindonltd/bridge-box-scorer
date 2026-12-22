import {
  apiRequest,
  loadMovementCatalog,
  routeParams,
} from "@/db/test/route-fixture";
import { beforeAll, describe, it, expect } from "vitest";
import { listTeamMovements } from "@/modules/movement-catalog/server";
import { GET } from "./route";

function detail(movementId: string) {
  return GET(
    apiRequest(`/api/movements/teams/detail/${movementId}`),
    routeParams({ movementId }),
  );
}

beforeAll(loadMovementCatalog);

describe("GET /api/movements/teams/detail/[movementId]", () => {
  it("returns a teams movement's layout by table, with home team NS and board numbers per round", async () => {
    const [spec] = await listTeamMovements(6);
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
    expect(body.result.tables[0].rounds).toHaveLength(spec.rounds);
    expect(body.result.tables[0].rounds[0]).toEqual({
      roundNumber: 1,
      ns: expect.any(String),
      ew: expect.any(String),
      boardStart: 1,
      boardEnd: spec.boardsPerRound,
    });
  });

  it("returns 400 for an invalid id", async () => {
    for (const id of ["1.5", "abc", "0", "-2"]) {
      const res = await detail(id);
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({
        success: false,
        error: "Invalid movement ID",
      });
    }
  });

  it("returns 404 when no supported teams movement has the id", async () => {
    const res = await detail("999999");
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: "Movement not found",
    });
  });
});
