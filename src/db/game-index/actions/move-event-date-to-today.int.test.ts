// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createDbHarness, type DbHarness } from "@/db/test/db-int-harness";
import type { NewBridgeGame } from "@/db/game-index/schema";

const TODAY = "2026-12-14";

function newGame(overrides: Partial<NewBridgeGame> = {}): NewBridgeGame {
  return {
    gameId: `g-${Math.random().toString(16).slice(2)}`,
    eventName: "Monday Pairs",
    director: "Jacqui",
    gameType: "PAIRS",
    scoringType: "MP",
    sectionName: "A",
    eventDate: TODAY,
    tables: 8,
    bridgewebsEventId: "evt-42",
    ...overrides,
  };
}

describe("moveEventDateToToday", () => {
  let harness: DbHarness;

  beforeEach(async () => {
    harness = createDbHarness("game-index");
    await harness.setup();
  });

  afterEach(() => {
    harness.teardown();
  });

  async function load() {
    const { createBridgeGame } =
      await import("@/db/game-index/actions/create-game");
    const { findGameById } =
      await import("@/db/game-index/queries/find-game-by-id");
    const { moveEventDateToToday } =
      await import("@/db/game-index/actions/move-event-date-to-today");
    return { createBridgeGame, findGameById, moveEventDateToToday };
  }

  it("moves an earlier date to today and clears the BridgeWebs event", async () => {
    const { createBridgeGame, findGameById, moveEventDateToToday } =
      await load();
    await createBridgeGame(newGame({ gameId: "g1", eventDate: "2026-12-13" }));

    await expect(moveEventDateToToday("g1", TODAY)).resolves.toEqual({
      changed: true,
    });

    const game = await findGameById("g1");
    expect(game?.eventDate).toBe(TODAY);
    expect(game?.bridgewebsEventId).toBeNull();
  });

  it("leaves a game dated today untouched, keeping its BridgeWebs event", async () => {
    const { createBridgeGame, findGameById, moveEventDateToToday } =
      await load();
    await createBridgeGame(newGame({ gameId: "g1" }));

    await expect(moveEventDateToToday("g1", TODAY)).resolves.toEqual({
      changed: false,
    });

    const game = await findGameById("g1");
    expect(game?.eventDate).toBe(TODAY);
    expect(game?.bridgewebsEventId).toBe("evt-42");
  });

  it("treats a full ISO timestamp on today as today", async () => {
    const { createBridgeGame, findGameById, moveEventDateToToday } =
      await load();
    await createBridgeGame(
      newGame({ gameId: "g1", eventDate: `${TODAY}T09:30:00.000Z` }),
    );

    await expect(moveEventDateToToday("g1", TODAY)).resolves.toEqual({
      changed: false,
    });
    expect((await findGameById("g1"))?.bridgewebsEventId).toBe("evt-42");
  });

  it("only touches the given game", async () => {
    const { createBridgeGame, findGameById, moveEventDateToToday } =
      await load();
    await createBridgeGame(newGame({ gameId: "g1", eventDate: "2026-12-13" }));
    await createBridgeGame(newGame({ gameId: "g2", eventDate: "2026-12-13" }));

    await moveEventDateToToday("g1", TODAY);

    expect((await findGameById("g2"))?.eventDate).toBe("2026-12-13");
  });
});
