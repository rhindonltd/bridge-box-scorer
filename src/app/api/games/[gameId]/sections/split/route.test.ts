import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  createTestGame,
  routeParams,
  seatPair,
  resultsChanged,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { getDb } from "@/db/games";
import { findPairs } from "@/db/games/queries/find-pairs";
import { findSections } from "@/db/games/queries/find-sections";
import { findTimerState } from "@/db/games/queries/find-timer-state";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { setSectionMovement } from "@/db/games/actions/set-section-movement";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { buildConfiguredTimerState } from "@/modules/timer";
import { materializeSwissRound } from "@/services/materialize-swiss-round";
import { POST } from "./route";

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
function post(gameId: string, body: unknown, token?: string) {
  return POST(
    apiRequest(`/api/games/${gameId}/sections/split`, {
      method: "POST",
      headers: token ? { "x-director-token": token } : {},
      body,
    }),
    routeParams({ gameId }),
  );
}

const split = {
  from: "A",
  newSection: "B",
  tablesToNewSection: 2,
  newLabel: "Spill",
  fromLabel: "Main",
};

async function sectionsOf(gameId: string) {
  const db = (await getDb(gameId))!;
  return findSections(db);
}

async function seatsOf(gameId: string) {
  const db = (await getDb(gameId))!;
  return (await findPairs(db)).map((p) => p.initialSeat).sort();
}

const timerConfig = () =>
  buildConfiguredTimerState({
    boardsPerRound: 2,
    totalRounds: 4,
    playDuration: 420,
    moveDuration: 60,
    breaks: [],
    requiresDrawBetweenRounds: false,
  });

describe("POST /api/games/[gameId]/sections/split", () => {
  it("moves the top tables and their pairs into the new section and tells the game's devices", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    await seatPair(gameId, "A1NS");
    await seatPair(gameId, "A3NS");
    await seatPair(gameId, "A4EW");
    clearBroadcasts();
    const res = await post(gameId, split, directorToken);
    expect(res.status).toBe(200);
    expect(await sectionsOf(gameId)).toEqual([
      expect.objectContaining({ section: "A", label: "Main", tables: 2 }),
      expect.objectContaining({ section: "B", label: "Spill", tables: 2 }),
    ]);
    expect(await seatsOf(gameId)).toEqual(["A1NS", "B1NS", "B2EW"]);
    expect((await findGameById(gameId))?.tables).toBe(4);
    const sent = broadcasts();
    // Seats were renumbered, so every results screen asks again.
    expect(sent).toContainEqual(resultsChanged(gameId));
    expect(sent).toContainEqual({
      room: `game:${gameId}`,
      event: "game:updated",
      payload: { game: expect.objectContaining({ gameId, tables: 4 }) },
    });
    expect(sent).toContainEqual({
      room: `game:${gameId}`,
      event: "game:participants",
      payload: {
        participants: expect.arrayContaining([
          expect.objectContaining({ initialSeat: "B1NS" }),
        ]),
      },
    });
    // Each affected device learns its seat moved.
    expect(sent).toContainEqual({
      room: `game:${gameId}`,
      event: "game:seatRenumbered",
      payload: {
        gameId,
        moves: expect.arrayContaining([
          { from: "A3NS", to: "B1NS" },
          { from: "A4EW", to: "B2EW" },
        ]),
      },
    });
  });

  it("clears the movement and the timer of both sections", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    await setSectionMovement(gameId, "A", {
      source: "MITCHELL",
      mitchell: { tables: 4, rounds: 4, boardsPerRound: 2 },
    });
    await updateTimerState(gameId, "A", timerConfig());
    clearBroadcasts();
    const res = await post(gameId, split, directorToken);
    expect(res.status).toBe(200);
    expect((await sectionsOf(gameId)).map((s) => s.selectedMovement)).toEqual([
      null,
      null,
    ]);
    expect(await findTimerState(gameId, "A")).toBeNull();
    const cleared = broadcasts().filter((b) => b.event === "timer:cleared");
    expect(cleared).toEqual([
      {
        room: `game:${gameId}:timer:A`,
        event: "timer:cleared",
        payload: { section: "A" },
      },
      {
        room: `game:${gameId}:timer:B`,
        event: "timer:cleared",
        payload: { section: "B" },
      },
    ]);
  });

  it("does not announce seat moves when no pair sat at a moved table", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    await seatPair(gameId, "A1NS");
    clearBroadcasts();
    const res = await post(gameId, split, directorToken);
    expect(res.status).toBe(200);
    const events = broadcasts().map((b) => b.event);
    expect(events).toContain("game:participants");
    expect(events).toContain("timer:cleared");
    expect(events).not.toContain("game:seatRenumbered");
    expect(await seatsOf(gameId)).toEqual(["A1NS"]);
  });

  it("returns 400 and changes nothing once the game has started", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    await materializeSwissRound(
      gameId,
      "A",
      2,
      1,
      2,
      [
        { tableNumber: 1, ns: 1, ew: 3 },
        { tableNumber: 2, ns: 2, ew: 4 },
      ],
      null,
    );
    clearBroadcasts();
    const res = await post(gameId, split, directorToken);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: expect.stringMatching(/already started/i),
    });
    expect((await sectionsOf(gameId)).map((s) => s.section)).toEqual(["A"]);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 400 with the reason when the new section already exists", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    const res = await post(
      gameId,
      { ...split, newSection: "A" },
      directorToken,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "Section A already exists",
    });
    expect(broadcasts()).toEqual([]);
  });

  it("returns 400 with the reason when the source section is too small to split", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    const res = await post(gameId, split, directorToken);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: expect.stringContaining("Cannot split section A"),
    });
    expect((await sectionsOf(gameId)).map((s) => s.tables)).toEqual([3]);
  });

  it("returns 400 for a malformed body", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    const res = await post(gameId, { from: "A" }, directorToken);
    expect(res.status).toBe(400);
    expect((await sectionsOf(gameId)).map((s) => s.section)).toEqual(["A"]);
  });

  it("returns 401 and changes nothing without the game's director token", async () => {
    const { gameId } = await createTestGame({ tables: 4 });
    const res = await post(gameId, split);
    expect(res.status).toBe(401);
    expect((await sectionsOf(gameId)).map((s) => s.section)).toEqual(["A"]);
  });

  it("returns 409 and changes nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    await finaliseGame(gameId);
    const res = await post(gameId, split, directorToken);
    expect(res.status).toBe(409);
    expect((await sectionsOf(gameId)).map((s) => s.section)).toEqual(["A"]);
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await post("no-such-game", split, "tok");
    expect(res.status).toBe(404);
  });
  it("still splits the section when there is no live socket server", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 4 });
    await seatPair(gameId, "A3NS");
    await withoutSocketServer(async () => {
      const res = await post(gameId, split, directorToken);
      expect(res.status).toBe(200);
    });
    expect(await seatsOf(gameId)).toEqual(["B1NS"]);
  });
});
