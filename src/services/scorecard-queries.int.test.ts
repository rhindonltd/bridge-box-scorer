// @vitest-environment node
/**
 * How many SQL statements building one personal scorecard takes.
 *
 * The scorecard used to read each board it shows with a query of its own (about
 * five statements per board played), so its cost grew with the session: 148
 * statements for 26 boards. It now reads every board in one pass, so the count
 * is the same however many boards were played. These tests hold that: they
 * compare a small and a large session and cap the absolute count.
 *
 * Statements are counted where they are prepared (`better-sqlite3`), across
 * every database the call touches.
 */
import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadMovementCatalog } from "@/db/test/route-fixture";
import { requireGameDb } from "@/db/games";
import { seedGame, type SeedGameOptions } from "@/scripts/e2e/seed-game";
import { buildPairScorecard } from "@/services/scorecard-service";

/** The most statements one scorecard may take, for any session size. */
const CEILING = 40;

afterEach(() => vi.restoreAllMocks());

/** Statements prepared while building `seat`'s scorecard (after a warm-up). */
async function statementsFor(options: SeedGameOptions, seat = "A1NS") {
  const game = await seedGame(options);
  const db = requireGameDb(game.gameId);
  // The first call opens and migrates; measure the steady state.
  const warm = await buildPairScorecard(db, game.gameId, seat);
  expect(warm?.boards.length).toBeGreaterThan(0);

  const prepare = vi.spyOn(Database.prototype, "prepare");
  await buildPairScorecard(db, game.gameId, seat);
  const count = prepare.mock.calls.length;
  prepare.mockRestore();
  return { count, boards: warm!.boards.length };
}

describe("personal scorecard: SQL statements", () => {
  it("takes the same number however many boards were played", async () => {
    const small = await statementsFor({
      scoring: "MP",
      tables: 5,
      rounds: 5,
      boardsPerRound: 2,
      play: "all",
    });
    const large = await statementsFor({
      scoring: "MP",
      tables: 13,
      rounds: 13,
      boardsPerRound: 2,
      play: "all",
    });

    expect(small.boards).toBe(10);
    expect(large.boards).toBe(26);
    expect(large.count).toBe(small.count);
    expect(large.count).toBeLessThan(CEILING);
  });

  it("stays flat with three boards a round and a longer session", async () => {
    const wide = await statementsFor({
      scoring: "XIMP",
      tables: 21,
      rounds: 9,
      boardsPerRound: 3,
      play: "all",
    });
    const narrow = await statementsFor({
      scoring: "XIMP",
      tables: 5,
      rounds: 5,
      boardsPerRound: 2,
      play: "all",
    });

    expect(wide.boards).toBe(27);
    expect(wide.count).toBe(narrow.count);
  });

  it("stays flat when sections are ranked apart", async () => {
    const separate = await statementsFor({
      scoring: "MP",
      tables: 5,
      rounds: 5,
      boardsPerRound: 2,
      play: "all",
      combinedRanking: false,
      scenario: { sections: 2 },
    });
    expect(separate.count).toBeLessThan(CEILING);
  });

  it("stays flat for a Swiss Pairs event", async () => {
    await loadMovementCatalog();
    const swiss = await statementsFor({
      scoring: "SWISS_PAIRS_MP",
      tables: 4,
      rounds: 3,
      boardsPerRound: 2,
      play: "all",
    });
    expect(swiss.count).toBeLessThan(CEILING);
  });

  it("does not grow with the number of pairs it has to score against", async () => {
    const few = await statementsFor({
      scoring: "MP",
      tables: 5,
      rounds: 5,
      boardsPerRound: 2,
      play: "all",
    });
    const many = await statementsFor({
      scoring: "MP",
      tables: 31,
      rounds: 9,
      boardsPerRound: 3,
      play: "all",
    });
    expect(many.count).toBe(few.count);
  });
});
