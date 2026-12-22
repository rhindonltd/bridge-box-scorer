import {
  apiRequest,
  broadcasts,
  createTestGame,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real action, which one test makes fail to reach the 500 path.
vi.mock("@/db/games/actions/set-absence-treatment", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/games/actions/set-absence-treatment")
    >();
  return { setAbsenceTreatment: vi.fn(real.setAbsenceTreatment) };
});
import { setAbsenceTreatment } from "@/db/games/actions/set-absence-treatment";

import { recordWithdrawal } from "@/db/games/actions/record-withdrawal";
import { addExpectedLateSeat } from "@/db/games/queries/expected-late-seats";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { requireGameDb } from "@/db/games";
import { expectedLateSeats } from "@/db/games/tables/expected-late-seats";
import { seatOccupancy } from "@/db/games/tables/seat-occupancy";
import { eq } from "drizzle-orm";
import type { PairSeat } from "@/model/participants";

import { PATCH } from "./route";

/** Run `fn` with no live socket server, as when the route is reached before one starts. */
async function withoutSocketServer(fn: () => Promise<void>) {
  const holder = globalThis as { __bridgeBoxIO?: unknown };
  const previous = holder.__bridgeBoxIO;
  holder.__bridgeBoxIO = null;
  try {
    await fn();
  } finally {
    holder.__bridgeBoxIO = previous;
  }
}
function patch(gameId: string, body: unknown, token?: string) {
  return PATCH(
    apiRequest(`/api/games/${gameId}/absences`, {
      method: "PATCH",
      headers: token ? { "x-director-token": token } : {},
      body,
    }),
    routeParams({ gameId }),
  );
}

async function treatmentOf(gameId: string, seat: PairSeat) {
  const db = await requireGameDb(gameId);
  return db
    .select()
    .from(seatOccupancy)
    .where(eq(seatOccupancy.seat, seat))
    .get()?.withdrawalTreatment;
}

async function markTreatment(gameId: string, seat: PairSeat) {
  const db = await requireGameDb(gameId);
  return db
    .select()
    .from(expectedLateSeats)
    .where(eq(expectedLateSeats.seat, seat))
    .get()?.treatment;
}

describe("PATCH /api/games/[gameId]/absences", () => {
  it("sets how a withdrawn pair's missed boards score", async () => {
    const { gameId, directorToken } = await startTestGame();
    expect((await recordWithdrawal(gameId, "A1NS", 1)).ok).toBe(true);
    expect(await treatmentOf(gameId, "A1NS")).toBeNull();

    const res = await patch(
      gameId,
      { seat: "A1NS", treatment: "REMOVED" },
      directorToken,
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, result: {} });
    expect(await treatmentOf(gameId, "A1NS")).toBe("REMOVED");
    expect(await treatmentOf(gameId, "A1EW")).toBeNull();
    const back = await patch(
      gameId,
      { seat: "A1NS", treatment: "AVERAGE" },
      directorToken,
    );
    expect(back.status).toBe(200);
    expect(await treatmentOf(gameId, "A1NS")).toBe("AVERAGE");
  });

  it("sets the treatment for a seat marked expected late that nobody has filled", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    await addExpectedLateSeat(await requireGameDb(gameId), "A2EW");

    const res = await patch(
      gameId,
      { seat: "A2EW", treatment: "REMOVED" },
      directorToken,
    );

    expect(res.status).toBe(200);
    expect(await markTreatment(gameId, "A2EW")).toBe("REMOVED");
  });

  it("pushes a fresh leaderboard when a device is watching it", async () => {
    const { gameId, directorToken } = await startTestGame();
    await recordWithdrawal(gameId, "A1NS", 1);
    // One device is in the game's leaderboard room.
    const io = (
      globalThis as unknown as {
        __bridgeBoxIO: {
          sockets: { adapter: { rooms: Map<string, Set<string>> } };
        };
      }
    ).__bridgeBoxIO;
    io.sockets.adapter.rooms.set(`game:${gameId}:leaderboard`, new Set(["s1"]));
    try {
      const res = await patch(
        gameId,
        { seat: "A1NS", treatment: "REMOVED" },
        directorToken,
      );
      expect(res.status).toBe(200);
    } finally {
      io.sockets.adapter.rooms.clear();
    }
    expect(broadcasts().map((b) => [b.room, b.event])).toEqual([
      [`game:${gameId}:leaderboard`, "leaderboard:sync"],
    ]);
  });

  it("returns 404 for a seat with no late arrival or withdrawal", async () => {
    const { gameId, directorToken } = await startTestGame();
    const res = await patch(
      gameId,
      { seat: "A1NS", treatment: "REMOVED" },
      directorToken,
    );
    expect(res.status).toBe(404);
    expect(await treatmentOf(gameId, "A1NS")).toBeNull();
    expect(broadcasts()).toEqual([]);
  });

  it("returns 400 for a Swiss pairs event and for a teams event", async () => {
    for (const details of [
      { eventFormat: "SWISS" },
      { gameType: "TEAMS" as const },
    ]) {
      const { gameId, directorToken } = await createTestGame(details);
      const res = await patch(
        gameId,
        { seat: "A1NS", treatment: "REMOVED" },
        directorToken,
      );
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({
        error: "This doesn't apply to this event.",
      });
    }
  });

  it("returns 400 for an unknown treatment or a missing seat", async () => {
    const { gameId, directorToken } = await startTestGame();
    await recordWithdrawal(gameId, "A1NS", 1);
    for (const body of [
      { seat: "A1NS", treatment: "PENALISED" },
      { seat: "", treatment: "REMOVED" },
      { treatment: "REMOVED" },
    ]) {
      expect((await patch(gameId, body, directorToken)).status).toBe(400);
    }
    expect(await treatmentOf(gameId, "A1NS")).toBeNull();
  });

  it("returns 401 and changes nothing without the game's director token", async () => {
    const { gameId } = await startTestGame();
    await recordWithdrawal(gameId, "A1NS", 1);
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      const res = await patch(
        gameId,
        { seat: "A1NS", treatment: "REMOVED" },
        token,
      );
      expect(res.status).toBe(401);
    }
    expect(await treatmentOf(gameId, "A1NS")).toBeNull();
  });

  it("returns 409 and changes nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await startTestGame();
    await recordWithdrawal(gameId, "A1NS", 1);
    await finaliseGame(gameId);
    const res = await patch(
      gameId,
      { seat: "A1NS", treatment: "REMOVED" },
      directorToken,
    );
    expect(res.status).toBe(409);
    expect(await treatmentOf(gameId, "A1NS")).toBeNull();
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await patch(
      "no-such-game",
      { seat: "A1NS", treatment: "REMOVED" },
      "tok",
    );
    expect(res.status).toBe(404);
  });

  it("returns a generic 500 when the update fails unexpectedly", async () => {
    const { gameId, directorToken } = await startTestGame();
    vi.mocked(setAbsenceTreatment).mockRejectedValueOnce(
      new Error("disk full"),
    );
    const res = await patch(
      gameId,
      { seat: "A1NS", treatment: "REMOVED" },
      directorToken,
    );
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
  });
  it("still sets the treatment when there is no live socket server", async () => {
    const { gameId, directorToken } = await startTestGame();
    await recordWithdrawal(gameId, "A1NS", 1);
    await withoutSocketServer(async () => {
      const res = await patch(
        gameId,
        { seat: "A1NS", treatment: "REMOVED" },
        directorToken,
      );
      expect(res.status).toBe(200);
    });
    expect(await treatmentOf(gameId, "A1NS")).toBe("REMOVED");
  });
});
