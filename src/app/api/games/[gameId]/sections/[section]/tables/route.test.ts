import {
  apiRequest,
  broadcasts,
  createTestGame,
  routeParams,
  seatPair,
  clearBroadcasts,
  resultsChanged,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real action, which one test makes fail to reach the 500 path.
vi.mock("@/db/games/actions/update-section-tables", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/games/actions/update-section-tables")
    >();
  return { updateSectionTables: vi.fn(real.updateSectionTables) };
});
import { updateSectionTables } from "@/db/games/actions/update-section-tables";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { GET as listSections } from "../../route";
import { PUT } from "./route";

function put(gameId: string, section: string, body: unknown, token?: string) {
  return PUT(
    apiRequest(`/api/games/${gameId}/sections/${section}/tables`, {
      method: "PUT",
      headers: token ? { "x-director-token": token } : {},
      body,
    }),
    routeParams({ gameId, section }),
  );
}

async function tablesOf(gameId: string, section = "A") {
  const res = await listSections(
    apiRequest(`/api/games/${gameId}/sections`),
    routeParams({ gameId }),
  );
  const body = (await res.json()) as {
    result: { sections: { section: string; tables: number }[] };
  };
  return body.result.sections.find((s) => s.section === section)?.tables;
}

describe("PUT /api/games/[gameId]/sections/[section]/tables", () => {
  it("resizes the section, updates the game's table count and tells the game's devices", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    const res = await put(gameId, "A", { tables: 6 }, directorToken);
    expect(res.status).toBe(200);
    expect(await tablesOf(gameId)).toBe(6);
    expect((await findGameById(gameId))?.tables).toBe(6);
    expect(broadcasts()).toEqual([
      {
        room: `game:${gameId}`,
        event: "game:updated",
        payload: { game: expect.objectContaining({ gameId, tables: 6 }) },
      },
      resultsChanged(gameId),
    ]);
  });

  it("shrinks the section when no seated pair is beyond the new count", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    await seatPair(gameId, "A2NS");
    const res = await put(gameId, "A", { tables: 2 }, directorToken);
    expect(res.status).toBe(200);
    expect(await tablesOf(gameId)).toBe(2);
  });

  it("returns 404 when the section does not exist", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await put(gameId, "Z", { tables: 6 }, directorToken);
    expect(res.status).toBe(404);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 400 for an invalid table count", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    const res = await put(gameId, "A", { tables: 0 }, directorToken);
    expect(res.status).toBe(400);
    expect(await tablesOf(gameId)).toBe(4);
  });

  it("returns 401 and changes nothing without the game's director token", async () => {
    const { gameId } = await createTestGame({ tables: 4 });
    const res = await put(gameId, "A", { tables: 6 });
    expect(res.status).toBe(401);
    expect(await tablesOf(gameId)).toBe(4);
  });

  it("returns 400 with the reason when a seated pair is beyond the new count", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    await seatPair(gameId, "A3NS");
    clearBroadcasts();
    const res = await put(gameId, "A", { tables: 2 }, directorToken);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: expect.stringContaining("table 3 has seated participants"),
    });
    expect(await tablesOf(gameId)).toBe(4);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 409 and changes nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    await finaliseGame(gameId);
    const res = await put(gameId, "A", { tables: 6 }, directorToken);
    expect(res.status).toBe(409);
    expect(await tablesOf(gameId)).toBe(4);
  });

  it("returns a generic 500 when resizing fails unexpectedly", async () => {
    const { gameId, directorToken } = await createTestGame();
    vi.mocked(updateSectionTables).mockRejectedValueOnce(
      new Error("db exploded"),
    );
    const res = await put(gameId, "A", { tables: 6 }, directorToken);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(broadcasts()).toEqual([]);
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await put("no-such-game", "A", { tables: 6 }, "tok");
    expect(res.status).toBe(404);
  });
  it("returns 400 when the section is missing from the route", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    const res = await PUT(
      apiRequest(`/api/games/${gameId}/sections//tables`, {
        method: "PUT",
        headers: { "x-director-token": directorToken },
        body: { tables: 6 },
      }),
      routeParams({ gameId }),
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "Invalid request",
    });
    expect(await tablesOf(gameId)).toBe(4);
  });
});
