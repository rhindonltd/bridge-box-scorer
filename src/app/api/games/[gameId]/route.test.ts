import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  createTestGame,
  routeParams,
  startTestGame,
  resultsChanged,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real action, which one test makes fail to reach the 500 path.
vi.mock(
  "@/db/game-index/actions/update-combined-ranking",
  async (importOriginal) => {
    const real =
      await importOriginal<
        typeof import("@/db/game-index/actions/update-combined-ranking")
      >();
    return { updateCombinedRanking: vi.fn(real.updateCombinedRanking) };
  },
);
import { updateCombinedRanking } from "@/db/game-index/actions/update-combined-ranking";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { setSectionMovement } from "@/db/games/actions/set-section-movement";
import { findSections } from "@/db/games/queries/find-sections";
import { requireGameDb } from "@/db/games";
import { GET, PATCH } from "./route";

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
function get(gameId: string) {
  return GET(apiRequest(`/api/games/${gameId}`), routeParams({ gameId }));
}

function patch(gameId: string, body: unknown, token?: string) {
  return PATCH(
    apiRequest(`/api/games/${gameId}`, {
      method: "PATCH",
      headers: token ? { "x-director-token": token } : {},
      body,
    }),
    routeParams({ gameId }),
  );
}

const MITCHELL = {
  source: "MITCHELL",
  mitchell: { tables: 4, rounds: 4, boardsPerRound: 2, shareAndRelay: true },
} as const;

describe("GET /api/games/[gameId]", () => {
  it("returns the game to anyone", async () => {
    const { gameId } = await createTestGame({ eventName: "Tuesday Pairs" });
    const res = await get(gameId);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: {
        game: expect.objectContaining({
          gameId,
          eventName: "Tuesday Pairs",
          gameType: "PAIRS",
        }),
      },
    });
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await get("no-such-game");
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({ success: false });
  });
});

describe("PATCH /api/games/[gameId]", () => {
  it("sets combined ranking and tells the game's devices", async () => {
    const { gameId, directorToken } = await createTestGame();
    const before = (await findGameById(gameId))?.combinedRanking;
    const res = await patch(
      gameId,
      { combinedRanking: !before },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect((await findGameById(gameId))?.combinedRanking).toBe(!before);
    expect(broadcasts()).toEqual([
      {
        room: `game:${gameId}`,
        event: "game:updated",
        payload: {
          game: expect.objectContaining({ gameId, combinedRanking: !before }),
        },
      },
      resultsChanged(gameId),
    ]);
  });

  it("updates the event details that do not change the structure, keeping the movement", async () => {
    const { gameId, directorToken } = await createTestGame();
    await setSectionMovement(gameId, "A", MITCHELL);
    const res = await patch(
      gameId,
      {
        eventName: "Monday Club",
        director: "Pat",
        leadCardRequired: true,
        handEntryEnabled: true,
      },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect(await findGameById(gameId)).toMatchObject({
      eventName: "Monday Club",
      director: "Pat",
      leadCardRequired: true,
      handEntryEnabled: true,
    });
    const sections = await findSections(await requireGameDb(gameId));
    expect(sections[0].selectedMovement).not.toBeNull();
    expect(broadcasts().map((b) => b.event)).toEqual([
      "game:updated",
      "game:changed",
    ]);
  });

  it("clears each section's movement and its timer when the game type changes", async () => {
    const { gameId, directorToken } = await createTestGame();
    await setSectionMovement(gameId, "A", MITCHELL);
    const res = await patch(
      gameId,
      { gameType: "TEAMS", scoringType: "IMP" },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect((await findGameById(gameId))?.gameType).toBe("TEAMS");
    const sections = await findSections(await requireGameDb(gameId));
    expect(sections.map((s) => s.selectedMovement)).toEqual([null]);
    expect(broadcasts().map((b) => [b.room, b.event])).toEqual([
      [`game:${gameId}:timer:A`, "timer:cleared"],
      [`game:${gameId}:section:A`, "game:sectionUpdated"],
      [`game:${gameId}`, "game:updated"],
      [`game:${gameId}`, "game:updated"],
      [`game:${gameId}`, "game:changed"],
    ]);
  });

  it.each([
    [
      "the scoring alone",
      { scoringType: "BAM" },
      "A pairs game cannot be scored by BAM",
    ],
    [
      "the game type alone",
      { gameType: "TEAMS" },
      "A teams game cannot be scored by MP",
    ],
  ])(
    "refuses a change of %s that leaves a game scored the wrong way",
    async (_, change, error) => {
      const { gameId, directorToken } = await createTestGame();
      const before = await findGameById(gameId);
      const res = await patch(gameId, change, directorToken);
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toEqual({ success: false, error });
      expect(await findGameById(gameId)).toEqual(before);
    },
  );

  it("keeps the movement when the game type is set to its current value", async () => {
    const { gameId, directorToken } = await createTestGame();
    await setSectionMovement(gameId, "A", MITCHELL);
    const res = await patch(gameId, { gameType: "PAIRS" }, directorToken);
    expect(res.status).toBe(200);
    const sections = await findSections(await requireGameDb(gameId));
    expect(sections[0].selectedMovement).not.toBeNull();
  });

  it.each([
    ["game type", { gameType: "TEAMS" }],
    ["format", { eventFormat: "SWISS" }],
    ["scoring", { scoringType: "XIMP" }],
  ])(
    "returns 409 and changes nothing when the %s changes after the start",
    async (_, change) => {
      const { gameId, directorToken } = await startTestGame();
      const before = await findGameById(gameId);
      const res = await patch(
        gameId,
        { eventName: "Renamed", ...change },
        directorToken,
      );
      expect(res.status).toBe(409);
      await expect(res.json()).resolves.toEqual({
        success: false,
        error:
          "The game has started, so its type, format and scoring can no longer be changed.",
      });
      expect(await findGameById(gameId)).toEqual(before);
      const sections = await findSections(await requireGameDb(gameId));
      expect(sections[0].selectedMovement).not.toBeNull();
      expect(broadcasts()).toEqual([]);
    },
  );

  it("still saves other event details after the start, with the structure sent unchanged", async () => {
    const { gameId, directorToken } = await startTestGame();
    const { gameType, eventFormat, scoringType } =
      (await findGameById(gameId))!;
    const res = await patch(
      gameId,
      { eventName: "Renamed", gameType, eventFormat, scoringType },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect((await findGameById(gameId))?.eventName).toBe("Renamed");
  });

  it("saves the event date and BridgeWebs event, and refreshes the Join list", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await patch(
      gameId,
      { eventDate: "2026-12-15", bridgewebsEventId: "evt-7" },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect(await findGameById(gameId)).toMatchObject({
      bridgewebsEventId: "evt-7",
    });
    expect(String((await findGameById(gameId))?.eventDate)).toContain(
      "2026-12-15",
    );
    expect(broadcasts().map((b) => [b.room, b.event])).toEqual([
      [null, "joinable-games"],
      [`game:${gameId}`, "game:updated"],
      [`game:${gameId}`, "game:changed"],
    ]);
  });

  it("drops the BridgeWebs event when the date moves and none is named", async () => {
    const { gameId, directorToken } = await createTestGame();
    await patch(gameId, { bridgewebsEventId: "evt-7" }, directorToken);
    expect((await findGameById(gameId))?.bridgewebsEventId).toBe("evt-7");
    await patch(gameId, { eventDate: "2026-12-15" }, directorToken);
    expect((await findGameById(gameId))?.bridgewebsEventId).toBeNull();
  });

  it("clears the BridgeWebs event when given null", async () => {
    const { gameId, directorToken } = await createTestGame();
    await patch(gameId, { bridgewebsEventId: "evt-7" }, directorToken);
    const res = await patch(gameId, { bridgewebsEventId: null }, directorToken);
    expect(res.status).toBe(200);
    expect((await findGameById(gameId))?.bridgewebsEventId).toBeNull();
  });

  it("leaves the Join list alone when the date did not change", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await patch(
      gameId,
      { eventDate: "2026-01-05", eventName: "Monday" },
      directorToken,
    );
    expect(res.status).toBe(200);
    expect(broadcasts().map((b) => b.event)).toEqual([
      "game:updated",
      "game:changed",
    ]);
  });

  it("returns 400 for an event date that is not date-only", async () => {
    const { gameId, directorToken } = await createTestGame();
    const before = await findGameById(gameId);
    const res = await patch(
      gameId,
      { eventDate: "2026-12-15T10:00:00.000Z" },
      directorToken,
    );
    expect(res.status).toBe(400);
    expect(await findGameById(gameId)).toEqual(before);
  });

  it("returns 400 for an empty update and for an unknown game type", async () => {
    const { gameId, directorToken } = await createTestGame();
    for (const body of [{}, { gameType: "SOLITAIRE" }, { eventName: "" }]) {
      const res = await patch(gameId, body, directorToken);
      expect(res.status).toBe(400);
    }
    expect(broadcasts()).toEqual([]);
  });

  it("returns 401 and changes nothing without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const other = await createTestGame();
    clearBroadcasts();
    for (const token of [undefined, other.directorToken]) {
      const res = await patch(gameId, { eventName: "Hijacked" }, token);
      expect(res.status).toBe(401);
    }
    expect((await findGameById(gameId))?.eventName).toBe("Test Pairs");
    expect(broadcasts()).toEqual([]);
  });

  it("returns 409 and changes nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    await finaliseGame(gameId);
    const res = await patch(gameId, { eventName: "Late edit" }, directorToken);
    expect(res.status).toBe(409);
    expect((await findGameById(gameId))?.eventName).toBe("Test Pairs");
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await patch("no-such-game", { eventName: "X" }, "tok");
    expect(res.status).toBe(404);
  });

  it("returns a generic 500 when an update fails unexpectedly", async () => {
    const { gameId, directorToken } = await createTestGame();
    vi.mocked(updateCombinedRanking).mockRejectedValueOnce(
      new Error("disk full"),
    );
    const res = await patch(gameId, { combinedRanking: true }, directorToken);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(broadcasts()).toEqual([]);
  });
  it("still saves the settings when there is no live socket server", async () => {
    const { gameId, directorToken } = await createTestGame();
    await withoutSocketServer(async () => {
      const res = await patch(gameId, { combinedRanking: true }, directorToken);
      expect(res.status).toBe(200);
    });
    expect((await findGameById(gameId))?.combinedRanking).toBe(true);
  });
});
