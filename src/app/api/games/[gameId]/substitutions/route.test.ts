import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  createTestGame,
  routeParams,
  seatPair,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real action, which one test makes fail to reach the 500 path.
vi.mock(
  "@/db/games/actions/set-substitution-options",
  async (importOriginal) => {
    const real =
      await importOriginal<
        typeof import("@/db/games/actions/set-substitution-options")
      >();
    return { setSubstitutionOptions: vi.fn(real.setSubstitutionOptions) };
  },
);
import { setSubstitutionOptions } from "@/db/games/actions/set-substitution-options";
import { setSectionMovement } from "@/db/games/actions/set-section-movement";
import { handoverSeat } from "@/db/games/actions/handover-seat";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { requireGameDb } from "@/db/games";
import { seatOccupancy } from "@/db/games/tables/seat-occupancy";
import { eq } from "drizzle-orm";
import type { PairSeat } from "@/model/participants";
import { POST as startGame } from "@/app/api/games/[gameId]/start/route";
import { PATCH } from "./route";

const SEATS = ["A1NS", "A1EW", "A2NS", "A2EW", "A3NS", "A3EW"];

/**
 * A started three-table Mitchell game in which a late pair has taken over seat
 * A1NS from the pair that began it, so the seat has two occupancies.
 */
async function gameWithSubstitution() {
  const game = await createTestGame({ tables: 3 });
  await setSectionMovement(game.gameId, "A", {
    source: "MITCHELL",
    mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
  });
  for (const seat of SEATS) await seatPair(game.gameId, seat);
  const started = await startGame(
    apiRequest(`/api/games/${game.gameId}/start`, {
      method: "POST",
      headers: { "x-director-token": game.directorToken },
    }),
    routeParams({ gameId: game.gameId }),
  );
  expect(started.status).toBe(200);
  await handoverSeat(game.gameId, {
    seat: "A1NS",
    realPair: {
      player1: { firstName: "Late", lastName: "One" },
      player2: { firstName: "Late", lastName: "Two" },
    },
    secretKey: "late-secret",
  });
  clearBroadcasts();
  return game;
}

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
    apiRequest(`/api/games/${gameId}/substitutions`, {
      method: "PATCH",
      headers: token ? { "x-director-token": token } : {},
      body,
    }),
    routeParams({ gameId }),
  );
}

async function occupancies(gameId: string, seat: PairSeat) {
  const db = await requireGameDb(gameId);
  return db
    .select()
    .from(seatOccupancy)
    .where(eq(seatOccupancy.seat, seat))
    .orderBy(seatOccupancy.id)
    .all();
}

describe("PATCH /api/games/[gameId]/substitutions", () => {
  it("splits the seat, sets each occupant's eligibility and tells the game's devices", async () => {
    const { gameId, directorToken } = await gameWithSubstitution();
    const [earlier, arriving] = await occupancies(gameId, "A1NS");
    expect([earlier.split, arriving.split]).toEqual([0, 0]);

    const res = await patch(
      gameId,
      {
        seat: "A1NS",
        split: true,
        eligibility: [
          { id: earlier.id, eligible: false },
          { id: arriving.id, eligible: true },
        ],
      },
      directorToken,
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, result: {} });
    const after = await occupancies(gameId, "A1NS");
    expect(after.map((o) => [o.split, o.standing, o.isMainLine])).toEqual([
      [1, "WITHOUT_STANDING", 0],
      [1, "ACTIVE", 0],
    ]);
    expect(broadcasts().map((b) => [b.room, b.event])).toEqual([
      [`game:${gameId}`, "game:participants"],
      [`game:${gameId}`, "game:changed"],
    ]);
  });

  it("merges the seat into one line led by the chosen main pair", async () => {
    const { gameId, directorToken } = await gameWithSubstitution();
    const [earlier, arriving] = await occupancies(gameId, "A1NS");

    const res = await patch(
      gameId,
      {
        seat: "A1NS",
        split: false,
        eligibility: [
          { id: earlier.id, eligible: true },
          { id: arriving.id, eligible: true },
        ],
        mainOccupancyId: earlier.id,
      },
      directorToken,
    );

    expect(res.status).toBe(200);
    const after = await occupancies(gameId, "A1NS");
    expect(after.map((o) => [o.split, o.standing, o.isMainLine])).toEqual([
      [0, "ACTIVE", 1],
      [0, "ACTIVE", 0],
    ]);
  });

  it("works on a seat with a single pair and ignores ids that belong to other seats", async () => {
    const { gameId, directorToken } = await gameWithSubstitution();
    const [other] = await occupancies(gameId, "A1EW");
    const [only] = await occupancies(gameId, "A2NS");

    const res = await patch(
      gameId,
      {
        seat: "A2NS",
        split: true,
        eligibility: [
          { id: only.id, eligible: false },
          { id: other.id, eligible: false },
        ],
      },
      directorToken,
    );

    expect(res.status).toBe(200);
    expect((await occupancies(gameId, "A2NS"))[0]).toMatchObject({
      split: 1,
      standing: "WITHOUT_STANDING",
    });
    expect((await occupancies(gameId, "A1EW"))[0]).toMatchObject({
      split: 0,
      standing: "ACTIVE",
    });
  });

  it("returns 404 when no pair is seated at the seat", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    const res = await patch(
      gameId,
      { seat: "A2NS", split: false, eligibility: [{ id: 1, eligible: true }] },
      directorToken,
    );
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      error: "No pair is seated there.",
    });
    expect(broadcasts()).toEqual([]);
  });

  it("returns 400 for a teams event and changes nothing", async () => {
    const { gameId, directorToken } = await createTestGame({
      gameType: "TEAMS",
    });
    const res = await patch(
      gameId,
      { seat: "A1NS", split: true, eligibility: [{ id: 1, eligible: true }] },
      directorToken,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "Substitution options do not apply to a teams event.",
    });
    expect(broadcasts()).toEqual([]);
  });

  it("returns 400 for a body missing the eligibility list or with an empty one", async () => {
    const { gameId, directorToken } = await gameWithSubstitution();
    for (const body of [
      { seat: "A1NS", split: true },
      { seat: "A1NS", split: true, eligibility: [] },
      { seat: "A1NS", eligibility: [{ id: 1, eligible: true }] },
    ]) {
      expect((await patch(gameId, body, directorToken)).status).toBe(400);
    }
    expect((await occupancies(gameId, "A1NS")).map((o) => o.split)).toEqual([
      0, 0,
    ]);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 401 and changes nothing without the game's director token", async () => {
    const { gameId } = await gameWithSubstitution();
    const other = await createTestGame();
    const [earlier] = await occupancies(gameId, "A1NS");
    for (const token of [undefined, other.directorToken]) {
      const res = await patch(
        gameId,
        {
          seat: "A1NS",
          split: true,
          eligibility: [{ id: earlier.id, eligible: false }],
        },
        token,
      );
      expect(res.status).toBe(401);
    }
    expect((await occupancies(gameId, "A1NS")).map((o) => o.split)).toEqual([
      0, 0,
    ]);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 409 and changes nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await gameWithSubstitution();
    const [earlier] = await occupancies(gameId, "A1NS");
    await finaliseGame(gameId);
    const res = await patch(
      gameId,
      {
        seat: "A1NS",
        split: true,
        eligibility: [{ id: earlier.id, eligible: false }],
      },
      directorToken,
    );
    expect(res.status).toBe(409);
    expect((await occupancies(gameId, "A1NS")).map((o) => o.split)).toEqual([
      0, 0,
    ]);
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await patch(
      "no-such-game",
      { seat: "A1NS", split: true, eligibility: [{ id: 1, eligible: true }] },
      "tok",
    );
    expect(res.status).toBe(404);
  });

  it("returns a generic 500 when the update fails unexpectedly", async () => {
    const { gameId, directorToken } = await gameWithSubstitution();
    const [earlier] = await occupancies(gameId, "A1NS");
    vi.mocked(setSubstitutionOptions).mockRejectedValueOnce(
      new Error("disk full"),
    );
    const res = await patch(
      gameId,
      {
        seat: "A1NS",
        split: true,
        eligibility: [{ id: earlier.id, eligible: false }],
      },
      directorToken,
    );
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(broadcasts()).toEqual([]);
  });
  it("still saves the options when there is no live socket server", async () => {
    const { gameId, directorToken } = await gameWithSubstitution();
    const [earlier, arriving] = await occupancies(gameId, "A1NS");
    await withoutSocketServer(async () => {
      const res = await patch(
        gameId,
        {
          seat: "A1NS",
          split: true,
          eligibility: [
            { id: earlier.id, eligible: false },
            { id: arriving.id, eligible: true },
          ],
        },
        directorToken,
      );
      expect(res.status).toBe(200);
    });
    expect((await occupancies(gameId, "A1NS")).map((o) => o.split)).toEqual([
      1, 1,
    ]);
    expect(broadcasts()).toEqual([]);
  });
});
