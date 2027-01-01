import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  createTestGame,
  routeParams,
  seatPair,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real action, which one test makes fail to reach the 500 path.
vi.mock("@/db/games/actions/record-withdrawal", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/games/actions/record-withdrawal")
    >();
  return { recordWithdrawal: vi.fn(real.recordWithdrawal) };
});
import { recordWithdrawal } from "@/db/games/actions/record-withdrawal";

import { confirmBoardResult } from "@/db/games/actions/set-board-result";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { requireGameDb } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import { seatOccupancy } from "@/db/games/tables/seat-occupancy";
import { getDb as getGameIndexDb } from "@/db/game-index";
import { games } from "@/db/game-index/schema";
import { eq } from "drizzle-orm";
import type { PairSeat } from "@/model/participants";

import { GET, PATCH } from "./route";

function get(gameId: string, token?: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/pairs`, {
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}

function patch(gameId: string, body: unknown, token?: string) {
  return PATCH(
    apiRequest(`/api/games/${gameId}/pairs`, {
      method: "PATCH",
      headers: token ? { "x-director-token": token } : {},
      body,
    }),
    routeParams({ gameId }),
  );
}

async function roster(gameId: string, token: string) {
  const res = await get(gameId, token);
  const body = (await res.json()) as {
    result: { roster: { seat: string; status: string }[] };
  };
  return Object.fromEntries(body.result.roster.map((r) => [r.seat, r.status]));
}

async function boardStatuses(gameId: string, seat: string) {
  const db = await requireGameDb(gameId);
  const rows = await db.select().from(boards);
  return rows
    .filter((b) => b.ns === seat || b.ew === seat)
    .map((b) => `${b.roundNumber}:${b.boardNumber}:${b.status}`);
}

async function occupancyOf(gameId: string, seat: PairSeat) {
  const db = await requireGameDb(gameId);
  return db
    .select()
    .from(seatOccupancy)
    .where(eq(seatOccupancy.seat, seat))
    .get();
}

describe("GET /api/games/[gameId]/pairs", () => {
  it("lists every seated pair with its status", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    await seatPair(gameId, "A1NS");
    await seatPair(gameId, "A1EW");
    const res = await get(gameId, directorToken);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: {
        roster: [
          { seat: "A1EW", pair: "Ann A1EW & Bob A1EW", status: "ACTIVE" },
          { seat: "A1NS", pair: "Ann A1NS & Bob A1NS", status: "ACTIVE" },
        ],
      },
    });
  });

  it("is empty for a teams event", async () => {
    const { gameId, directorToken } = await createTestGame({
      gameType: "TEAMS",
    });
    const res = await get(gameId, directorToken);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { roster: [] },
    });
  });

  it("returns 401 without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      expect((await get(gameId, token)).status).toBe(401);
    }
  });

  it("returns 404 for a game that does not exist", async () => {
    expect((await get("no-such-game", "tok")).status).toBe(404);
  });
});

describe("PATCH /api/games/[gameId]/pairs", () => {
  it("withdraws a pair from its current round, abandons its unplayed boards and kills its device token", async () => {
    const game = await startTestGame();
    const { gameId, directorToken } = game;
    const oldSecret = (await occupancyOf(gameId, "A1NS"))?.secretKey;
    expect(oldSecret).toBe(game.tokens.A1NS);

    const res = await patch(
      gameId,
      { seat: "A1NS", action: "withdraw" },
      directorToken,
    );

    expect(res.status).toBe(200);
    expect(
      (await boardStatuses(gameId, "A1NS")).every((s) => s.endsWith(":ABSENT")),
    ).toBe(true);
    const occupancy = await occupancyOf(gameId, "A1NS");
    expect(occupancy).toMatchObject({
      standing: "WITHDRAWN",
      withdrawnInRound: 1,
    });
    expect(occupancy?.secretKey).not.toBe(oldSecret);
    expect(await roster(gameId, directorToken)).toMatchObject({
      A1NS: "WITHDRAWN",
      A1EW: "ACTIVE",
    });
    expect(broadcasts().map((b) => [b.room, b.event])).toEqual([
      [`game:${gameId}`, "game:scheduleChanged"],
      [`game:${gameId}`, "game:updated"],
      [`game:${gameId}`, "game:participants"],
      [`game:${gameId}`, "game:changed"],
    ]);
  });

  it("keeps the rounds already played when the pair is in a later round", async () => {
    const { gameId, directorToken } = await startTestGame();
    const db = await requireGameDb(gameId);
    for (const boardNumber of [1, 2]) {
      await confirmBoardResult(
        db,
        { section: "A", roundNumber: 1, tableNumber: 1, boardNumber },
        "3NTN=",
      );
    }

    const res = await patch(
      gameId,
      { seat: "A1NS", action: "withdraw" },
      directorToken,
    );

    expect(res.status).toBe(200);
    expect(await boardStatuses(gameId, "A1NS")).toEqual([
      "1:1:CONFIRMED",
      "1:2:CONFIRMED",
      "2:3:ABSENT",
      "2:4:ABSENT",
      "3:5:ABSENT",
      "3:6:ABSENT",
    ]);
    expect((await occupancyOf(gameId, "A1NS"))?.withdrawnInRound).toBe(2);
  });

  it("returns 400 and changes nothing when the pair has already withdrawn", async () => {
    const { gameId, directorToken } = await startTestGame();
    await patch(gameId, { seat: "A1NS", action: "withdraw" }, directorToken);
    clearBroadcasts();
    const res = await patch(
      gameId,
      { seat: "A1NS", action: "withdraw" },
      directorToken,
    );
    expect(res.status).toBe(400);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 400 when the game has not started, so the pair has no boards to miss", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    await seatPair(gameId, "A1NS");
    const res = await patch(
      gameId,
      { seat: "A1NS", action: "withdraw" },
      directorToken,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "There are no boards left for this pair to play.",
    });
    expect((await occupancyOf(gameId, "A1NS"))?.standing).toBe("ACTIVE");
  });

  it("returns 400 for a Swiss pairs event and for a teams event", async () => {
    for (const details of [
      { eventFormat: "SWISS" },
      { gameType: "TEAMS" as const },
    ]) {
      const { gameId, directorToken } = await createTestGame(details);
      const res = await patch(
        gameId,
        { seat: "A1NS", action: "withdraw" },
        directorToken,
      );
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({
        error: "This doesn't apply to this event.",
      });
    }
  });

  it("returns 400 for an unknown action, since reinstating goes through a code", async () => {
    const { gameId, directorToken } = await startTestGame();
    for (const body of [
      { seat: "A1NS", action: "reinstate" },
      { seat: "", action: "withdraw" },
      { action: "withdraw" },
    ]) {
      expect((await patch(gameId, body, directorToken)).status).toBe(400);
    }
    expect((await occupancyOf(gameId, "A1NS"))?.standing).toBe("ACTIVE");
    expect(broadcasts()).toEqual([]);
  });

  it("returns 401 and withdraws nobody without the game's director token", async () => {
    const { gameId } = await startTestGame();
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      const res = await patch(
        gameId,
        { seat: "A1NS", action: "withdraw" },
        token,
      );
      expect(res.status).toBe(401);
    }
    expect((await occupancyOf(gameId, "A1NS"))?.standing).toBe("ACTIVE");
    expect(broadcasts()).toEqual([]);
  });

  it("returns 409 and changes nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await startTestGame();
    await finaliseGame(gameId);
    const res = await patch(
      gameId,
      { seat: "A1NS", action: "withdraw" },
      directorToken,
    );
    expect(res.status).toBe(409);
    expect((await occupancyOf(gameId, "A1NS"))?.standing).toBe("ACTIVE");
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await patch(
      "no-such-game",
      { seat: "A1NS", action: "withdraw" },
      "tok",
    );
    expect(res.status).toBe(404);
  });

  it("returns a generic 500 when the withdrawal fails unexpectedly", async () => {
    const { gameId, directorToken } = await startTestGame();
    vi.mocked(recordWithdrawal).mockRejectedValueOnce(new Error("disk full"));
    const res = await patch(
      gameId,
      { seat: "A1NS", action: "withdraw" },
      directorToken,
    );
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(broadcasts()).toEqual([]);
  });
  it("returns 400 with the reason the withdrawal gives for refusing", async () => {
    const { gameId, directorToken } = await startTestGame();
    vi.mocked(recordWithdrawal).mockResolvedValueOnce({
      ok: false,
      error: "This pair has already withdrawn.",
    });
    const res = await patch(
      gameId,
      { seat: "A1NS", action: "withdraw" },
      directorToken,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "This pair has already withdrawn.",
    });
    expect(broadcasts()).toEqual([]);
  });
  it("returns 400 with a general message when the withdrawal gives no reason", async () => {
    const { gameId, directorToken } = await startTestGame();
    vi.mocked(recordWithdrawal).mockResolvedValueOnce({ ok: false });
    const res = await patch(
      gameId,
      { seat: "A1NS", action: "withdraw" },
      directorToken,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "Could not withdraw this pair.",
    });
  });
  it("still withdraws the pair and tells the devices when the game's index row vanishes mid-request", async () => {
    const { gameId, directorToken } = await startTestGame();
    // The row goes after the event-type check and before the game is re-read.
    vi.mocked(recordWithdrawal).mockImplementationOnce(async (...args) => {
      const result = await vi
        .importActual<typeof import("@/db/games/actions/record-withdrawal")>(
          "@/db/games/actions/record-withdrawal",
        )
        .then((real) => real.recordWithdrawal(...args));
      getGameIndexDb().delete(games).where(eq(games.gameId, gameId)).run();
      return result;
    });
    const res = await patch(
      gameId,
      { seat: "A1NS", action: "withdraw" },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect((await occupancyOf(gameId, "A1NS"))?.standing).toBe("WITHDRAWN");
    expect(broadcasts().map((b) => b.event)).toEqual([
      "game:scheduleChanged",
      "game:participants",
      "game:changed",
    ]);
  });
  it("still withdraws the pair when there is no live socket server", async () => {
    const { gameId, directorToken } = await startTestGame();
    const holder = globalThis as { __bridgeBoxIO?: unknown };
    const previous = holder.__bridgeBoxIO;
    holder.__bridgeBoxIO = null;
    try {
      const res = await patch(
        gameId,
        { seat: "A1NS", action: "withdraw" },
        directorToken,
      );
      expect(res.status).toBe(200);
    } finally {
      holder.__bridgeBoxIO = previous;
    }
    expect((await occupancyOf(gameId, "A1NS"))?.standing).toBe("WITHDRAWN");
    expect(broadcasts()).toEqual([]);
  });
});
