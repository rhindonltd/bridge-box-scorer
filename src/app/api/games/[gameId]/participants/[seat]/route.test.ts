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
// The real action, which one test makes fail to reach the 500 path.
vi.mock("@/db/games/actions/delete-participant", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/games/actions/delete-participant")
    >();
  return { deleteParticipant: vi.fn(real.deleteParticipant) };
});
import { deleteParticipant } from "@/db/games/actions/delete-participant";
import { setSectionMovement } from "@/db/games/actions/set-section-movement";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { findPairs } from "@/db/games/queries/find-pairs";
import { requireGameDb } from "@/db/games";
import { players } from "@/db/games/tables/players";
import { POST as startGame } from "@/app/api/games/[gameId]/start/route";
import { DELETE } from "./route";

function evict(gameId: string, seat: string, token?: string) {
  return DELETE(
    apiRequest(
      `/api/games/${gameId}/participants/${encodeURIComponent(seat)}`,
      {
        method: "DELETE",
        headers: token ? { "x-director-token": token } : {},
      },
    ),
    routeParams({ gameId }),
  );
}

async function seatedSeats(gameId: string) {
  const pairs = await findPairs(await requireGameDb(gameId));
  return pairs.map((p) => p.initialSeat).sort();
}

describe("DELETE /api/games/[gameId]/participants/[seat]", () => {
  it("evicts the pair, removes its players and tells the game's devices", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    await seatPair(gameId, "A1NS");
    await seatPair(gameId, "A1EW");
    const db = await requireGameDb(gameId);
    expect(await db.select().from(players)).toHaveLength(4);
    clearBroadcasts();

    const res = await evict(gameId, "A1NS", directorToken);

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, result: {} });
    expect(await seatedSeats(gameId)).toEqual(["A1EW"]);
    expect(await db.select().from(players)).toHaveLength(2);
    expect(broadcasts()).toEqual([
      {
        room: `game:${gameId}`,
        event: "game:participants",
        payload: { participants: expect.any(Array) },
      },
      {
        room: `game:${gameId}`,
        event: "game:seatEvicted",
        payload: { gameId, seat: "A1NS" },
      },
      resultsChanged(gameId),
    ]);
    expect(
      (broadcasts()[0].payload as { participants: unknown[] }).participants,
    ).toHaveLength(1);
  });

  it("succeeds without changing anything for a seat nobody holds", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    await seatPair(gameId, "A1EW");
    const res = await evict(gameId, "A2NS", directorToken);
    expect(res.status).toBe(200);
    expect(await seatedSeats(gameId)).toEqual(["A1EW"]);
  });

  it("returns 400 and keeps the pair once the game has started", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    await setSectionMovement(gameId, "A", {
      source: "MITCHELL",
      mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
    });
    for (const seat of ["A1NS", "A1EW", "A2NS", "A2EW", "A3NS", "A3EW"]) {
      await seatPair(gameId, seat);
    }
    const started = await startGame(
      apiRequest(`/api/games/${gameId}/start`, {
        method: "POST",
        headers: { "x-director-token": directorToken },
      }),
      routeParams({ gameId }),
    );
    expect(started.status).toBe(200);
    clearBroadcasts();

    const res = await evict(gameId, "A1NS", directorToken);

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: expect.stringMatching(/already started/i),
    });
    expect(await seatedSeats(gameId)).toHaveLength(6);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 400 for a malformed seat", async () => {
    const { gameId, directorToken } = await createTestGame();
    await seatPair(gameId, "A1NS");
    for (const seat of ["not-a-seat", "A1XX", "1NS"]) {
      const res = await evict(gameId, seat, directorToken);
      expect(res.status).toBe(400);
    }
    expect(await seatedSeats(gameId)).toEqual(["A1NS"]);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 401 and evicts nobody without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const other = await createTestGame();
    await seatPair(gameId, "A1NS");
    for (const token of [undefined, other.directorToken]) {
      const res = await evict(gameId, "A1NS", token);
      expect(res.status).toBe(401);
    }
    expect(await seatedSeats(gameId)).toEqual(["A1NS"]);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 409 and evicts nobody once the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    await seatPair(gameId, "A1NS");
    await finaliseGame(gameId);
    const res = await evict(gameId, "A1NS", directorToken);
    expect(res.status).toBe(409);
    expect(await seatedSeats(gameId)).toEqual(["A1NS"]);
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await evict("no-such-game", "A1NS", "tok");
    expect(res.status).toBe(404);
  });

  it("returns a generic 500 when the eviction fails unexpectedly", async () => {
    const { gameId, directorToken } = await createTestGame();
    await seatPair(gameId, "A1NS");
    vi.mocked(deleteParticipant).mockRejectedValueOnce(new Error("disk full"));
    clearBroadcasts();
    const res = await evict(gameId, "A1NS", directorToken);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(await seatedSeats(gameId)).toEqual(["A1NS"]);
    expect(broadcasts()).toEqual([]);
  });
  it.each([
    ["has no participants segment", "/api/games/GID/pairs/A1NS"],
    ["ends at the participants segment", "/api/games/GID/participants/"],
  ])("returns 400 when the URL %s", async (_name, path) => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    await seatPair(gameId, "A1NS");
    const res = await DELETE(
      apiRequest(path.replace("GID", gameId), {
        method: "DELETE",
        headers: { "x-director-token": directorToken },
      }),
      routeParams({ gameId }),
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "Invalid seat",
    });
    expect(await seatedSeats(gameId)).toEqual(["A1NS"]);
  });
});
