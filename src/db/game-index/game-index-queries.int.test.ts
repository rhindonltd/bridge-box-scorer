// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createDbHarness, type DbHarness } from "@/db/test/db-int-harness";
/**
 * Integration coverage for the small game-index actions/queries: combined
 * ranking, tournament level, event-detail updates (incl. the undefined-current
 * guard) and isTeamsGame, against a real migrated game-index database.
 */
describe("game-index actions and queries", () => {
  let harness: DbHarness;
  beforeEach(async () => {
    harness = createDbHarness("game-index");
    await harness.setup();
  });
  afterEach(() => {
    harness.teardown();
  });
  async function seedGame(overrides: Record<string, unknown> = {}) {
    const { createBridgeGame } =
      await import("@/db/game-index/actions/create-game");
    return createBridgeGame({
      eventName: "Monday",
      gameType: "PAIRS",
      sectionName: "A",
      eventDate: "2025-01-01",
      tables: 4,
      selectedMovement: '{"source":"MITCHELL"}',
      ...overrides,
    } as never);
  }
  async function reload(gameId: string) {
    const { findGameById } =
      await import("@/db/game-index/queries/find-game-by-id");
    return findGameById(gameId);
  }
  it("updateCombinedRanking toggles the flag", async () => {
    const { updateCombinedRanking } =
      await import("@/db/game-index/actions/update-combined-ranking");
    const g = await seedGame();
    await updateCombinedRanking(g.gameId, true);
    expect((await reload(g.gameId))?.combinedRanking).toBe(true);
    await updateCombinedRanking(g.gameId, false);
    expect((await reload(g.gameId))?.combinedRanking).toBe(false);
  });
  it("updateTournamentLevel persists the level", async () => {
    const { updateTournamentLevel } =
      await import("@/db/game-index/actions/update-tournament-level");
    const { TournamentLevels } = await import("@/model/game-types");
    const g = await seedGame();
    const level = TournamentLevels[TournamentLevels.length - 1];
    await updateTournamentLevel(g.gameId, level);
    expect((await reload(g.gameId))?.tournamentLevel).toBe(level);
  });
  it("isTeamsGame is true only for TEAMS games and false for unknown ids", async () => {
    const { isTeamsGame } =
      await import("@/db/game-index/queries/is-teams-game");
    const pairs = await seedGame();
    const teams = await seedGame({ gameType: "TEAMS" });
    expect(await isTeamsGame(pairs.gameId)).toBe(false);
    expect(await isTeamsGame(teams.gameId)).toBe(true);
    expect(await isTeamsGame("missing")).toBe(false);
  });
  it("updateEventDetails writes every field and clears the movement on structural change", async () => {
    const { updateEventDetails } =
      await import("@/db/game-index/actions/update-event-details");
    const g = await seedGame();
    await updateEventDetails(g.gameId, {
      eventName: "Renamed",
      director: "Jo",
      gameType: "TEAMS",
      eventFormat: "SWISS",
      scoringType: "IMP",
      leadCardRequired: true,
      handEntryEnabled: true,
    });
    const after = await reload(g.gameId);
    expect(after).toMatchObject({
      eventName: "Renamed",
      director: "Jo",
      gameType: "TEAMS",
      eventFormat: "SWISS",
      scoringType: "IMP",
      leadCardRequired: true,
      handEntryEnabled: true,
      selectedMovement: null,
    });
  });
  it("updateEventDetails with an unknown game id is a no-op and does not throw", async () => {
    const { updateEventDetails } =
      await import("@/db/game-index/actions/update-event-details");
    await expect(
      updateEventDetails("missing", {
        gameType: "TEAMS",
        eventFormat: "SWISS",
        scoringType: "IMP",
      }),
    ).resolves.toEqual({ structuralChange: false, dateChanged: false });
  });

  it("updateEventDetails moves the date and drops the BridgeWebs event unless one is named", async () => {
    const { updateEventDetails } =
      await import("@/db/game-index/actions/update-event-details");
    const g = await seedGame({ bridgewebsEventId: "evt-1" });

    // Same day, written as a stored timestamp would be: nothing changes.
    await expect(
      updateEventDetails(g.gameId, { eventDate: "2025-01-01" }),
    ).resolves.toMatchObject({ dateChanged: false });
    expect(await reload(g.gameId)).toMatchObject({
      eventDate: "2025-01-01",
      bridgewebsEventId: "evt-1",
    });

    // A new day drops the old day's event.
    await expect(
      updateEventDetails(g.gameId, { eventDate: "2025-01-02" }),
    ).resolves.toMatchObject({ dateChanged: true });
    expect(await reload(g.gameId)).toMatchObject({
      eventDate: "2025-01-02",
      bridgewebsEventId: null,
    });

    // A new day with a new event keeps the one named.
    await updateEventDetails(g.gameId, {
      eventDate: "2025-01-03",
      bridgewebsEventId: "evt-9",
    });
    expect(await reload(g.gameId)).toMatchObject({
      eventDate: "2025-01-03",
      bridgewebsEventId: "evt-9",
    });
  });

  it("finaliseGame / reopenGame set and clear finalisedAt", async () => {
    const { finaliseGame, reopenGame } =
      await import("@/db/game-index/actions/set-finalised");
    const g = await seedGame();
    expect((await reload(g.gameId))?.finalisedAt).toBeNull();
    await finaliseGame(g.gameId);
    expect((await reload(g.gameId))?.finalisedAt).toEqual(expect.any(String));
    await reopenGame(g.gameId);
    expect((await reload(g.gameId))?.finalisedAt).toBeNull();
  });

  it("finalised games leave the open lists and appear in findFinalisedGames", async () => {
    const { finaliseGame, reopenGame } =
      await import("@/db/game-index/actions/set-finalised");
    const { findAllGames, findNotStartedGames } =
      await import("@/db/game-index/queries/find-all-games");
    const { findFinalisedGames } =
      await import("@/db/game-index/queries/find-finalised-games");
    const { findJoinableGames } =
      await import("@/db/game-index/queries/find-joinable-games");
    const future = "2999-01-01";
    const open = await seedGame({ eventDate: future });
    const done = await seedGame({ eventDate: future });
    await finaliseGame(done.gameId);

    const ids = (games: { gameId: string }[]) => games.map((x) => x.gameId);
    // Neither game has been started, so both belong to "Create Game", not
    // "Manage Game"; the finalised one is in neither.
    expect(await findAllGames()).toEqual([]);
    expect(ids(await findNotStartedGames())).toEqual([open.gameId]);
    expect(ids(await findJoinableGames())).toEqual([open.gameId]);
    expect(ids(await findFinalisedGames())).toEqual([done.gameId]);

    await reopenGame(done.gameId);
    expect(ids(await findNotStartedGames()).sort()).toEqual(
      [open.gameId, done.gameId].sort(),
    );
    expect(await findFinalisedGames()).toEqual([]);
  });
});
