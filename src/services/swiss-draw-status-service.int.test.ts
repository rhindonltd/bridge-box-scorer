// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

/**
 * Integration coverage for `readSwissDrawStatus` against a real game database:
 * which Swiss sections report a round ready to draw, using the draw's own gate
 * and the pairs / teams round-completion rules.
 */
describe("readSwissDrawStatus", () => {
  let tmpDir: string;
  let gameId: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "swiss-draw-status-"));
    process.env.DATABASE_GAMES_URL = tmpDir;
    gameId = `game-${Math.random().toString(16).slice(2)}`;
  });
  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function load() {
    const { createGameDb } = await import("@/db/games/actions/create-game");
    const { setSectionMovement } =
      await import("@/db/games/actions/set-section-movement");
    const { readSwissDrawStatus } = await import("./swiss-draw-status-service");
    const games = await import("@/db/games");
    const { boards } = await import("@/db/games/tables/boards");
    const { and, eq } = await import("drizzle-orm");
    await createGameDb(gameId, 2);
    const db = async () => (await games.getDb(gameId))!;
    return {
      setSectionMovement,
      status: async () => readSwissDrawStatus(await db()),
      /** Mark every board of `round` CONFIRMED with a result. */
      confirmRound: async (round: number) => {
        await (
          await db()
        )
          .update(boards)
          .set({ confirmedResult: "3NTN=", status: "CONFIRMED" })
          .where(eq(boards.roundNumber, round));
      },
      /** Reopen one board of `round` (a director correction pending). */
      reopenOneBoard: async (round: number) => {
        await (
          await db()
        )
          .update(boards)
          .set({ status: "PENDING_CONFIRMATION" })
          .where(
            and(
              eq(boards.roundNumber, round),
              eq(boards.tableNumber, 1),
              eq(boards.boardNumber, 1),
            ),
          );
      },
    };
  }

  async function startSwissPairs(totalRounds: number) {
    const t = await load();
    const { materializeSwissRound } =
      await import("@/services/materialize-swiss-round");
    await t.setSectionMovement(gameId, "A", {
      source: "SWISS",
      swiss: { tables: 2, rounds: totalRounds, boardsPerRound: 2 },
    });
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
    return t;
  }

  it("reports nothing for a section that is not Swiss", async () => {
    const t = await load();
    await t.setSectionMovement(gameId, "A", {
      source: "MITCHELL",
      mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
    });
    expect(await t.status()).toEqual([]);
  });

  it("reports nothing for a Swiss section before round 1 is drawn", async () => {
    const t = await load();
    await t.setSectionMovement(gameId, "A", {
      source: "SWISS",
      swiss: { tables: 2, rounds: 4, boardsPerRound: 2 },
    });
    expect(await t.status()).toEqual([]);
  });

  it("is not ready while round 1 still has results to come", async () => {
    const t = await startSwissPairs(4);
    expect(await t.status()).toEqual([
      { section: "A", round: 1, nextRound: 2, ready: false },
    ]);
  });

  it("is ready once every result for the round is in", async () => {
    const t = await startSwissPairs(4);
    await t.confirmRound(1);
    expect(await t.status()).toEqual([
      { section: "A", round: 1, nextRound: 2, ready: true },
    ]);
  });

  it("stops being ready when a result is reopened", async () => {
    const t = await startSwissPairs(4);
    await t.confirmRound(1);
    await t.reopenOneBoard(1);
    expect((await t.status())[0].ready).toBe(false);
  });

  it("is not ready after the last round, with nothing left to draw", async () => {
    const t = await startSwissPairs(1);
    await t.confirmRound(1);
    expect(await t.status()).toEqual([
      { section: "A", round: 1, nextRound: 2, ready: false },
    ]);
  });

  it("uses the teams rule for a Swiss Teams section", async () => {
    const t = await load();
    const { materializeSwissTeamsRound } =
      await import("@/services/materialize-swiss-teams-round");
    await t.setSectionMovement(gameId, "A", {
      source: "SWISS_TEAMS",
      swissTeams: { teams: 2, rounds: 3, boardsPerRound: 2 },
    });
    await materializeSwissTeamsRound(gameId, "A", 1, 2, 3, [{ a: 1, b: 2 }]);
    expect((await t.status())[0]).toEqual({
      section: "A",
      round: 1,
      nextRound: 2,
      ready: false,
    });
    await t.confirmRound(1);
    expect((await t.status())[0].ready).toBe(true);
  });
});
