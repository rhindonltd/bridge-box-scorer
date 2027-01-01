import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  createTestGame,
  routeParams,
  seatPair,
  resultsChanged,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real actions, which one test each makes fail to reach the 500 path.
vi.mock("@/db/games/actions/rename-section", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/db/games/actions/rename-section")>();
  return { renameSection: vi.fn(real.renameSection) };
});
vi.mock("@/db/games/actions/delete-section", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/db/games/actions/delete-section")>();
  return { deleteSection: vi.fn(real.deleteSection) };
});
import { renameSection } from "@/db/games/actions/rename-section";
import { deleteSection } from "@/db/games/actions/delete-section";
import { createSection } from "@/db/games/actions/create-section";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { GET as listSections } from "../route";
import { PATCH, DELETE } from "./route";

function call(
  method: "PATCH" | "DELETE",
  gameId: string,
  section: string,
  body?: unknown,
  token?: string,
) {
  const handler = method === "PATCH" ? PATCH : DELETE;
  return handler(
    apiRequest(`/api/games/${gameId}/sections/${section}`, {
      method,
      headers: token ? { "x-director-token": token } : {},
      body,
    }),
    routeParams({ gameId, section }),
  );
}

async function sectionsOf(gameId: string) {
  const res = await listSections(
    apiRequest(`/api/games/${gameId}/sections`),
    routeParams({ gameId }),
  );
  const body = (await res.json()) as {
    result: { sections: { section: string; label: string }[] };
  };
  return body.result.sections;
}

describe("PATCH /api/games/[gameId]/sections/[section]", () => {
  it("renames the section and tells the game's devices", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await call(
      "PATCH",
      gameId,
      "A",
      { label: "Room A" },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect(await sectionsOf(gameId)).toEqual([
      expect.objectContaining({ section: "A", label: "Room A" }),
    ]);
    expect(broadcasts()).toEqual([
      {
        room: `game:${gameId}`,
        event: "game:updated",
        payload: { game: expect.objectContaining({ gameId }) },
      },
      resultsChanged(gameId),
    ]);
  });

  it("returns 401 and renames nothing without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const res = await call("PATCH", gameId, "A", { label: "Room A" });
    expect(res.status).toBe(401);
    expect((await sectionsOf(gameId))[0].label).toBe("A");
  });

  it("returns 400 for a missing label", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await call("PATCH", gameId, "A", {}, directorToken);
    expect(res.status).toBe(400);
    expect((await sectionsOf(gameId))[0].label).toBe("A");
  });

  it("returns 400 with the reason for a section that does not exist", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await call(
      "PATCH",
      gameId,
      "Z",
      { label: "Zed" },
      directorToken,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: "Section Z does not exist",
    });
    expect(broadcasts()).toEqual([]);
  });

  it("returns 409 and renames nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    await finaliseGame(gameId);
    const res = await call(
      "PATCH",
      gameId,
      "A",
      { label: "Room A" },
      directorToken,
    );
    expect(res.status).toBe(409);
    expect((await sectionsOf(gameId))[0].label).toBe("A");
  });

  it("returns a generic 500 when renaming fails unexpectedly", async () => {
    const { gameId, directorToken } = await createTestGame();
    vi.mocked(renameSection).mockRejectedValueOnce(new Error("db exploded"));
    const res = await call(
      "PATCH",
      gameId,
      "A",
      { label: "Room A" },
      directorToken,
    );
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(broadcasts()).toEqual([]);
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await call("PATCH", "no-such-game", "A", { label: "x" }, "tok");
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/games/[gameId]/sections/[section]", () => {
  it("deletes the section, updates the game's table count and tells the game's devices", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    await createSection(gameId, { section: "B", label: "B", tables: 3 });
    clearBroadcasts();
    const res = await call("DELETE", gameId, "B", undefined, directorToken);
    expect(res.status).toBe(200);
    expect((await sectionsOf(gameId)).map((s) => s.section)).toEqual(["A"]);
    expect((await findGameById(gameId))?.tables).toBe(4);
    expect(broadcasts()).toEqual([
      {
        room: `game:${gameId}`,
        event: "game:updated",
        payload: { game: expect.objectContaining({ gameId, tables: 4 }) },
      },
      resultsChanged(gameId),
    ]);
  });

  it("returns 401 and deletes nothing without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const res = await call("DELETE", gameId, "A");
    expect(res.status).toBe(401);
    expect((await sectionsOf(gameId)).map((s) => s.section)).toEqual(["A"]);
  });

  it("returns 400 with the reason for a section that does not exist", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await call("DELETE", gameId, "Z", undefined, directorToken);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "Section Z does not exist",
    });
  });

  it("returns 400 and keeps the section while pairs are seated in it", async () => {
    const { gameId, directorToken } = await createTestGame();
    await seatPair(gameId, "A1NS");
    clearBroadcasts();
    const res = await call("DELETE", gameId, "A", undefined, directorToken);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: expect.stringContaining("seated participants"),
    });
    expect((await sectionsOf(gameId)).map((s) => s.section)).toEqual(["A"]);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 409 and deletes nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    await createSection(gameId, { section: "B", label: "B", tables: 3 });
    await finaliseGame(gameId);
    const res = await call("DELETE", gameId, "B", undefined, directorToken);
    expect(res.status).toBe(409);
    expect((await sectionsOf(gameId)).map((s) => s.section)).toEqual([
      "A",
      "B",
    ]);
  });

  it("returns a generic 500 when deleting fails unexpectedly", async () => {
    const { gameId, directorToken } = await createTestGame();
    vi.mocked(deleteSection).mockRejectedValueOnce(new Error("db exploded"));
    const res = await call("DELETE", gameId, "A", undefined, directorToken);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
  });
  it("returns 400 when the section is missing from the route", async () => {
    const { gameId, directorToken } = await createTestGame();
    const headers = { "x-director-token": directorToken };
    const renamed = await PATCH(
      apiRequest(`/api/games/${gameId}/sections/`, {
        method: "PATCH",
        headers,
        body: { label: "Main" },
      }),
      routeParams({ gameId }),
    );
    expect(renamed.status).toBe(400);
    await expect(renamed.json()).resolves.toMatchObject({
      error: "Invalid request",
    });
    const deleted = await DELETE(
      apiRequest(`/api/games/${gameId}/sections/`, {
        method: "DELETE",
        headers,
      }),
      routeParams({ gameId }),
    );
    expect(deleted.status).toBe(400);
    await expect(deleted.json()).resolves.toMatchObject({
      error: "Invalid request",
    });
    expect(await sectionsOf(gameId)).toHaveLength(1);
  });
});
