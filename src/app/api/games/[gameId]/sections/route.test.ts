import {
  apiRequest,
  broadcasts,
  createTestGame,
  routeParams,
  resultsChanged,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";

// The real action, which one test makes fail to reach the 500 path.
vi.mock("@/db/games/actions/create-section", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/db/games/actions/create-section")>();
  return { createSection: vi.fn(real.createSection) };
});

import { createSection } from "@/db/games/actions/create-section";
import { setSectionMovement } from "@/db/games/actions/set-section-movement";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { GET, POST } from "./route";

function post(gameId: string, body: unknown, token?: string) {
  return POST(
    apiRequest(`/api/games/${gameId}/sections`, {
      method: "POST",
      headers: token ? { "x-director-token": token } : {},
      body,
    }),
    routeParams({ gameId }),
  );
}

function get(gameId: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/sections`),
    routeParams({ gameId }),
  );
}

async function sectionsOf(gameId: string) {
  const res = await get(gameId);
  const body = (await res.json()) as {
    result: { sections: { section: string; label: string; tables: number }[] };
  };
  return body.result.sections;
}

describe("POST /api/games/[gameId]/sections", () => {
  it("adds the section, updates the game's table count and tells the game's devices", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });

    const res = await post(
      gameId,
      { section: "B", label: "Blue", tables: 3 },
      directorToken,
    );

    expect(res.status).toBe(200);
    expect(await sectionsOf(gameId)).toEqual([
      {
        section: "A",
        label: "A",
        tables: 4,
        ordinal: 0,
        selectedMovement: null,
      },
      {
        section: "B",
        label: "Blue",
        tables: 3,
        ordinal: 1,
        selectedMovement: null,
      },
    ]);
    expect((await findGameById(gameId))?.tables).toBe(7);
    expect(broadcasts()).toEqual([
      {
        room: `game:${gameId}`,
        event: "game:updated",
        payload: { game: expect.objectContaining({ gameId, tables: 7 }) },
      },
      resultsChanged(gameId),
    ]);
  });

  it("returns 401 and adds nothing without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const other = await createTestGame();

    for (const token of [undefined, other.directorToken]) {
      const res = await post(gameId, { section: "B", tables: 3 }, token);
      expect(res.status).toBe(401);
    }
    expect((await sectionsOf(gameId)).map((s) => s.section)).toEqual(["A"]);
  });

  it("returns 400 for an invalid body", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await post(gameId, { section: "B" }, directorToken);
    expect(res.status).toBe(400);
  });

  it("returns 400 with the reason for a section that already exists", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await post(gameId, { section: "A", tables: 3 }, directorToken);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: expect.stringContaining("A"),
    });
    expect(broadcasts()).toEqual([]);
  });

  it("returns 409 and adds nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    await finaliseGame(gameId);
    const res = await post(gameId, { section: "B", tables: 3 }, directorToken);
    expect(res.status).toBe(409);
    expect((await sectionsOf(gameId)).map((s) => s.section)).toEqual(["A"]);
  });

  it("returns a generic 500 when adding the section fails unexpectedly", async () => {
    const { gameId, directorToken } = await createTestGame();
    vi.mocked(createSection).mockRejectedValueOnce(new Error("disk full"));
    const res = await post(gameId, { section: "B", tables: 3 }, directorToken);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(broadcasts()).toEqual([]);
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await post("no-such-game", { section: "B", tables: 3 }, "tok");
    expect(res.status).toBe(404);
  });
});

describe("GET /api/games/[gameId]/sections", () => {
  it("lists the sections, with each selected movement parsed, to anyone", async () => {
    const { gameId } = await createTestGame({ tables: 4 });
    await setSectionMovement(gameId, "A", {
      source: "SPEC",
      specId: 7,
      boardsPerRound: 2,
    });

    const res = await get(gameId);

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: {
        sections: [
          {
            section: "A",
            label: "A",
            tables: 4,
            ordinal: 0,
            selectedMovement: {
              source: "SPEC",
              specId: 7,
              boardsPerRound: 2,
            },
          },
        ],
      },
    });
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await get("no-such-game");
    expect(res.status).toBe(404);
  });
});
