import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  createTestGame,
  gameChanged,
  loadMovementCatalog,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi, beforeAll } from "vitest";
// The real action, which one test makes fail to reach the 500 path.
vi.mock("@/db/game/actions/set-section-movement", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/game/actions/set-section-movement")
    >();
  return { setSectionMovement: vi.fn(real.setSectionMovement) };
});
import { setSectionMovement } from "@/db/game/actions/set-section-movement";
import { updateTimerState } from "@/db/game/actions/update-timer-state";
import { findTimerState } from "@/db/game/queries/find-timer-state";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { listTeamMovements } from "@/modules/movement-catalog/server";
import { buildConfiguredTimerState } from "@/modules/timer";
import { materializeSwissRound } from "@/services/swiss/materialize-swiss-round";
import { GET as listSections } from "../../route";
import { PUT } from "./route";

beforeAll(loadMovementCatalog);

/** PUT `{ movement }` to the section's movement route. */
function put(gameId: string, movement: unknown, token?: string, section = "A") {
  return PUT(
    apiRequest(`/api/games/${gameId}/sections/${section}/movement`, {
      method: "PUT",
      headers: token ? { "x-director-token": token } : {},
      body: { movement },
    }),
    routeParams({ gameId, section }),
  );
}

async function movementOf(gameId: string, section = "A") {
  const res = await listSections(
    apiRequest(`/api/games/${gameId}/sections`),
    routeParams({ gameId }),
  );
  const body = (await res.json()) as {
    result: {
      sections: { section: string; selectedMovement: unknown }[];
    };
  };
  return body.result.sections.find((s) => s.section === section)
    ?.selectedMovement;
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

describe("PUT /api/games/[gameId]/sections/[section]/movement", () => {
  it("sets a Mitchell movement and tells the section and the game", async () => {
    const { gameId, directorToken } = await createTestGame();
    const mitchell = { tables: 3, rounds: 3, boardsPerRound: 2 };
    const res = await put(
      gameId,
      { source: "MITCHELL", mitchell },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect(await movementOf(gameId)).toEqual({ source: "MITCHELL", mitchell });
    // A new movement makes any saved timer stale, so the timer room is reset.
    expect(broadcasts()).toEqual([
      {
        room: `game:${gameId}:timer:A`,
        event: "timer:cleared",
        payload: { section: "A" },
      },
      gameChanged(gameId, ["game", "results"]),
    ]);
  });

  it.each([
    [
      "AMERICAN_WHIST_TEAMS",
      "americanWhistTeams",
      { teams: 5, boardsPerRound: 4 },
    ],
    ["CIRCULATION_TEAMS", "circulationTeams", { boardsPerRound: 8 }],
    ["THURNER_TEAMS", "thurnerTeams", { teams: 8, boardsPerRound: 3 }],
    ["STAGGER_TEAMS", "staggerTeams", { teams: 6, boardsPerRound: 4 }],
    ["HEAD_TO_HEAD_TEAMS", "headToHeadTeams", { boardsPerRound: 12 }],
  ])("sets a %s movement", async (source, key, spec) => {
    const { gameId, directorToken } = await createTestGame({
      gameType: "TEAMS",
    });
    const res = await put(gameId, { source, [key]: spec }, directorToken);
    expect(res.status).toBe(200);
    expect(await movementOf(gameId)).toEqual({ source, [key]: spec });
  });

  it("sets a Swiss Pairs movement", async () => {
    const { gameId, directorToken } = await createTestGame();
    const swiss = { tables: 5, rounds: 7, boardsPerRound: 3 };
    const res = await put(gameId, { source: "SWISS", swiss }, directorToken);
    expect(res.status).toBe(200);
    expect(await movementOf(gameId)).toEqual({ source: "SWISS", swiss });
  });

  it("refuses a Circulation whose boards do not share out over four tables", async () => {
    const { gameId, directorToken } = await createTestGame({
      gameType: "TEAMS",
    });
    const res = await put(
      gameId,
      { source: "CIRCULATION_TEAMS", circulationTeams: { boardsPerRound: 6 } },
      directorToken,
    );
    expect(res.status).toBe(400);
    expect(await movementOf(gameId)).toBeNull();
  });

  it("refuses an American Whist with an even number of teams", async () => {
    const { gameId, directorToken } = await createTestGame({
      gameType: "TEAMS",
    });
    const res = await put(
      gameId,
      {
        source: "AMERICAN_WHIST_TEAMS",
        americanWhistTeams: { teams: 4, boardsPerRound: 4 },
      },
      directorToken,
    );
    expect(res.status).toBe(400);
    expect(await movementOf(gameId)).toBeNull();
  });

  it.each([
    [
      "a Standard Mitchell on an even number of tables",
      { tables: 4, rounds: 4, boardsPerRound: 2 },
      "Standard Mitchell requires an odd number of tables",
    ],
    [
      "a Share and Relay with fewer rounds than tables",
      { tables: 4, rounds: 3, boardsPerRound: 2, shareAndRelay: true },
      "Share and Relay Mitchell requires the number of rounds to equal the number of tables",
    ],
    [
      "a Skip Mitchell with as many rounds as tables",
      { tables: 4, rounds: 4, boardsPerRound: 2, skip: true },
      "Skip Mitchell must have fewer rounds than tables",
    ],
    [
      "a Mitchell with more rounds than tables",
      { tables: 3, rounds: 4, boardsPerRound: 2 },
      "A Mitchell cannot have more rounds than tables",
    ],
  ])(
    "refuses %s, saying why, and keeps the movement it had",
    async (_, mitchell, reason) => {
      const { gameId, directorToken } = await createTestGame();
      const valid = { tables: 3, rounds: 3, boardsPerRound: 2 };
      await setSectionMovement(gameId, "A", {
        source: "MITCHELL",
        mitchell: valid,
      });
      clearBroadcasts();

      const res = await put(
        gameId,
        { source: "MITCHELL", mitchell },
        directorToken,
      );

      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toEqual({
        success: false,
        error: `This movement can't be played: ${reason}`,
      });
      expect(await movementOf(gameId)).toEqual({
        source: "MITCHELL",
        mitchell: valid,
      });
      expect(broadcasts()).toEqual([]);
    },
  );

  it.each([
    [
      "Share and Relay",
      { tables: 4, rounds: 4, boardsPerRound: 2, shareAndRelay: true },
    ],
    ["Skip", { tables: 4, rounds: 3, boardsPerRound: 2, skip: true }],
  ])(
    "accepts a %s Mitchell on an even number of tables",
    async (_, mitchell) => {
      const { gameId, directorToken } = await createTestGame();
      const res = await put(
        gameId,
        { source: "MITCHELL", mitchell },
        directorToken,
      );
      expect(res.status).toBe(200);
      expect(await movementOf(gameId)).toEqual({
        source: "MITCHELL",
        mitchell,
      });
    },
  );

  it("refuses a stored pairs movement the catalogue does not hold", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await put(
      gameId,
      { source: "SPEC", specId: 999_999, boardsPerRound: 2 },
      directorToken,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Unknown movement",
    });
    expect(await movementOf(gameId)).toBeNull();
  });

  it("sets a stored pairs movement from its id and boards per round", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await put(
      gameId,
      { source: "SPEC", specId: 12, boardsPerRound: 2 },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect(await movementOf(gameId)).toEqual({
      source: "SPEC",
      specId: 12,
      boardsPerRound: 2,
    });
  });

  it("returns 400 for a stored pairs movement with no boards per round", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await put(
      gameId,
      { source: "SPEC", specId: 12 },
      directorToken,
    );
    expect(res.status).toBe(400);
    expect(await movementOf(gameId)).toBeNull();
  });

  it("returns 400 for a movement with an unknown source", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await put(gameId, { source: "HOWELL" }, directorToken);
    expect(res.status).toBe(400);
    expect(await movementOf(gameId)).toBeNull();
  });

  it("sets a stored teams movement from the teams library", async () => {
    const [stored] = await listTeamMovements(5);
    const { gameId, directorToken } = await createTestGame({
      gameType: "TEAMS",
    });
    const res = await put(
      gameId,
      { source: "TEAMS_SPEC", specId: stored.id, boardsPerRound: 8 },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect(await movementOf(gameId)).toEqual({
      source: "TEAMS_SPEC",
      specId: stored.id,
      boardsPerRound: 8,
    });
  });

  it("refuses a teams movement the app cannot run", async () => {
    const { gameId, directorToken } = await createTestGame({
      gameType: "TEAMS",
    });
    const res = await put(
      gameId,
      { source: "TEAMS_SPEC", specId: 999999, boardsPerRound: 8 },
      directorToken,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "Unknown teams movement",
    });
    expect(await movementOf(gameId)).toBeNull();
  });

  it("returns 400 for a teams movement with no boards per round", async () => {
    const { gameId, directorToken } = await createTestGame({
      gameType: "TEAMS",
    });
    const res = await put(
      gameId,
      { source: "TEAMS_SPEC", specId: 3 },
      directorToken,
    );
    expect(res.status).toBe(400);
  });

  it("clears the movement when it is null", async () => {
    const { gameId, directorToken } = await createTestGame();
    await setSectionMovement(gameId, "A", {
      source: "MITCHELL",
      mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
    });
    const res = await put(gameId, null, directorToken);
    expect(res.status).toBe(200);
    expect(await movementOf(gameId)).toBeNull();
  });

  it("clears the section's saved timer when the movement changes", async () => {
    const { gameId, directorToken } = await createTestGame();
    await setSectionMovement(gameId, "A", {
      source: "MITCHELL",
      mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
    });
    await updateTimerState(gameId, "A", timerConfig());
    clearBroadcasts();
    const res = await put(
      gameId,
      {
        source: "MITCHELL",
        mitchell: {
          tables: 4,
          rounds: 4,
          boardsPerRound: 2,
          shareAndRelay: true,
        },
      },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect(await findTimerState(gameId, "A")).toBeNull();
    expect(broadcasts()).toContainEqual({
      room: `game:${gameId}:timer:A`,
      event: "timer:cleared",
      payload: { section: "A" },
    });
  });

  it("keeps the section's saved timer when the same movement is saved again", async () => {
    const { gameId, directorToken } = await createTestGame();
    const mitchell = { tables: 3, rounds: 3, boardsPerRound: 2 };
    await setSectionMovement(gameId, "A", { source: "MITCHELL", mitchell });
    await updateTimerState(gameId, "A", timerConfig());
    clearBroadcasts();
    const res = await put(
      gameId,
      { source: "MITCHELL", mitchell },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect(await findTimerState(gameId, "A")).not.toBeNull();
    expect(broadcasts()).toEqual([gameChanged(gameId, ["game", "results"])]);
  });

  it("returns 401 and changes nothing without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const res = await put(gameId, {
      source: "MITCHELL",
      mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
    });
    expect(res.status).toBe(401);
    expect(await movementOf(gameId)).toBeNull();
  });

  it("returns 409 and changes nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    await finaliseGame(gameId);
    const res = await put(
      gameId,
      {
        source: "MITCHELL",
        mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
      },
      directorToken,
    );
    expect(res.status).toBe(409);
    expect(await movementOf(gameId)).toBeNull();
  });

  it("returns a generic 500 when saving the movement fails unexpectedly", async () => {
    const { gameId, directorToken } = await createTestGame();
    vi.mocked(setSectionMovement).mockRejectedValueOnce(
      new Error("db exploded"),
    );
    const res = await put(
      gameId,
      {
        source: "MITCHELL",
        mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
      },
      directorToken,
    );
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(await movementOf(gameId)).toBeNull();
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await put("no-such-game", null, "tok");
    expect(res.status).toBe(404);
  });

  describe("stationary pairs on a Swiss section", () => {
    const swiss = (over: Record<string, unknown> = {}) => ({
      tables: 2,
      rounds: 4,
      boardsPerRound: 2,
      ...over,
    });

    // Plays round 1 of a 2-table Swiss event so the section has a drawn round.
    async function drawRoundOne(gameId: string) {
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
    }

    it("records the old list for rounds already drawn when it changes mid-event", async () => {
      const { gameId, directorToken } = await createTestGame({ tables: 2 });
      await setSectionMovement(gameId, "A", {
        source: "SWISS",
        swiss: swiss({ stationaryPairs: [2] }),
      });
      await drawRoundOne(gameId);
      const res = await put(
        gameId,
        { source: "SWISS", swiss: swiss({ stationaryPairs: [2, 4] }) },
        directorToken,
      );
      expect(res.status).toBe(200);
      expect(await movementOf(gameId)).toEqual({
        source: "SWISS",
        swiss: swiss({
          stationaryPairs: [2, 4],
          stationaryEarlier: [{ throughRound: 1, pairs: [2] }],
        }),
      });
    });

    it("ignores any history the client sends", async () => {
      const { gameId, directorToken } = await createTestGame({ tables: 2 });
      await setSectionMovement(gameId, "A", {
        source: "SWISS",
        swiss: swiss({ stationaryPairs: [2] }),
      });
      await drawRoundOne(gameId);
      await put(
        gameId,
        {
          source: "SWISS",
          swiss: swiss({
            stationaryPairs: [2],
            stationaryEarlier: [{ throughRound: 1, pairs: [1, 2, 3] }],
          }),
        },
        directorToken,
      );
      expect(await movementOf(gameId)).toEqual({
        source: "SWISS",
        swiss: swiss({ stationaryPairs: [2] }),
      });
    });

    it("records nothing for a change made before any round is drawn", async () => {
      const { gameId, directorToken } = await createTestGame({ tables: 2 });
      await setSectionMovement(gameId, "A", {
        source: "SWISS",
        swiss: swiss(),
      });
      await put(
        gameId,
        { source: "SWISS", swiss: swiss({ stationaryPairs: [1] }) },
        directorToken,
      );
      expect(await movementOf(gameId)).toEqual({
        source: "SWISS",
        swiss: swiss({ stationaryPairs: [1] }),
      });
    });
  });
  it("returns 400 when the section is missing from the route", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await PUT(
      apiRequest(`/api/games/${gameId}/sections//movement`, {
        method: "PUT",
        headers: { "x-director-token": directorToken },
        body: {
          movement: {
            source: "MITCHELL",
            mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
          },
        },
      }),
      routeParams({ gameId }),
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "Invalid request",
    });
    expect(await movementOf(gameId)).toBeNull();
  });
  it("sets a Swiss Teams movement", async () => {
    const { gameId, directorToken } = await createTestGame({
      gameType: "TEAMS",
      eventFormat: "SWISS",
    });
    const swissTeams = { teams: 6, rounds: 5, boardsPerRound: 7 };
    const res = await put(
      gameId,
      { source: "SWISS_TEAMS", swissTeams },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect(await movementOf(gameId)).toEqual({
      source: "SWISS_TEAMS",
      swissTeams,
    });
  });

  describe("a Swiss event's round count changed, and nothing else", () => {
    const swiss = (rounds: number) => ({
      source: "SWISS",
      swiss: { tables: 2, rounds, boardsPerRound: 2 },
    });
    /** A started two-table Swiss section with `drawn` rounds drawn and a live timer. */
    async function swissWithTimer(drawn: number) {
      const { gameId, directorToken } = await createTestGame({ tables: 2 });
      expect((await put(gameId, swiss(4), directorToken)).status).toBe(200);
      for (let round = 1; round <= drawn; round++) {
        await materializeSwissRound(
          gameId,
          "A",
          2,
          round,
          2,
          [
            { tableNumber: 1, ns: 1, ew: 3 },
            { tableNumber: 2, ns: 2, ew: 4 },
          ],
          null,
        );
      }
      await updateTimerState(gameId, "A", {
        ...buildConfiguredTimerState({
          boardsPerRound: 2,
          totalRounds: 4,
          playDuration: 60,
          moveDuration: 30,
          requiresDrawBetweenRounds: true,
        }),
        phase: "awaitingDraw",
        round: drawn,
        drawnRound: drawn,
      });
      clearBroadcasts();
      return { gameId, directorToken };
    }

    it("keeps the timer and tells it the new count", async () => {
      const { gameId, directorToken } = await swissWithTimer(2);
      expect((await put(gameId, swiss(6), directorToken)).status).toBe(200);
      expect(await findTimerState(gameId, "A")).toMatchObject({
        phase: "awaitingDraw",
        round: 2,
        totalRounds: 6,
      });
      expect(broadcasts()).toEqual([
        {
          room: `game:${gameId}:timer:A`,
          event: "timer:sync",
          payload: expect.objectContaining({ totalRounds: 6 }),
        },
        gameChanged(gameId, ["game", "results"]),
      ]);
    });

    it("ending the event at the rounds already drawn finishes a timer waiting for the next", async () => {
      const { gameId, directorToken } = await swissWithTimer(2);
      expect((await put(gameId, swiss(2), directorToken)).status).toBe(200);
      expect(await findTimerState(gameId, "A")).toMatchObject({
        phase: "finished",
        round: 2,
        totalRounds: 2,
      });
    });

    it("refuses fewer rounds than already drawn, and changes nothing", async () => {
      const { gameId, directorToken } = await swissWithTimer(3);
      const before = await findTimerState(gameId, "A");
      const res = await put(gameId, swiss(2), directorToken);
      expect(res.status).toBe(409);
      await expect(res.json()).resolves.toEqual({
        success: false,
        error:
          "3 rounds have already been drawn, so the event cannot have fewer.",
      });
      expect(await movementOf(gameId)).toMatchObject({ swiss: { rounds: 4 } });
      expect(await findTimerState(gameId, "A")).toEqual(before);
      expect(broadcasts()).toEqual([]);
    });

    it("saves the new count without a socket server", async () => {
      const { gameId, directorToken } = await swissWithTimer(1);
      const holder = globalThis as { __bridgeBoxIO?: unknown };
      const server = holder.__bridgeBoxIO;
      holder.__bridgeBoxIO = null;
      try {
        expect((await put(gameId, swiss(5), directorToken)).status).toBe(200);
      } finally {
        holder.__bridgeBoxIO = server;
      }
      expect(await findTimerState(gameId, "A")).toMatchObject({
        totalRounds: 5,
      });
    });
  });
});
