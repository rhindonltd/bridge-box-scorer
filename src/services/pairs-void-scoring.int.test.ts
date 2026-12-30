// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import type { BoardOutcome } from "@/model/score";

/**
 * A Swiss Pairs match voided by the director (§3.3.8 / §3.3.9), from the
 * ruling writer through to the standings: `voidPairsMatch` stores the ruling
 * on `matches.ruling`, and the leaderboard credits the two pairs by fault
 * while every match still shares out 20 VP. The scorer's own rules are unit
 * tested in modules/scoring/swiss/swiss-mp-vp-overall.test.ts.
 */
vi.mock("@/db/game-index/queries/find-game-by-id", () => ({
  findGameById: vi.fn(async () => ({
    gameId: "g",
    gameType: "PAIRS",
    scoringType: "MP",
  })),
}));

let tmpDir: string;
let gameId: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pairs-void-"));
  process.env.DATABASE_GAMES_URL = tmpDir;
  gameId = `game-${Math.random().toString(16).slice(2)}`;
});
afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

/**
 * A three-table Swiss Pairs round 1 (1v4, 2v5, 3v6), two boards, played:
 * table 1 makes 3NT, table 2 4S and table 3 2S. Three tables, so the two left
 * after a void still form a field.
 */
async function playedRoundOne() {
  const { createGameDb } = await import("@/db/games/actions/create-game");
  const { setSectionMovement } =
    await import("@/db/games/actions/set-section-movement");
  const { materializeSwissRound } =
    await import("@/services/materialize-swiss-round");
  const games = await import("@/db/games");
  const { boards } = await import("@/db/games/tables/boards");
  const { eq } = await import("drizzle-orm");
  await createGameDb(gameId, 3);
  await setSectionMovement(gameId, "A", {
    source: "SWISS",
    swiss: { tables: 3, rounds: 3, boardsPerRound: 2 },
  });
  await materializeSwissRound(
    gameId,
    "A",
    3,
    1,
    2,
    [
      { tableNumber: 1, ns: 1, ew: 4 },
      { tableNumber: 2, ns: 2, ew: 5 },
      { tableNumber: 3, ns: 3, ew: 6 },
    ],
    null,
  );
  const db = (await games.getDb(gameId))!;
  for (const [table, result] of [
    [1, "3NTN="],
    [2, "4SN="],
    [3, "2SN="],
  ] as const) {
    await db
      .update(boards)
      .set({ confirmedResult: result as BoardOutcome, status: "CONFIRMED" })
      .where(eq(boards.tableNumber, table));
  }
  return db;
}

/** Each pair's round-1 VP, by pair id. */
async function roundOneVp(): Promise<Record<string, number>> {
  const games = await import("@/db/games");
  const { computeSectionLeaderboards } =
    await import("@/services/leaderboard-service");
  const db = (await games.getDb(gameId))!;
  const [section] = await computeSectionLeaderboards(db, gameId);
  const lines = section.overallScore.lines as {
    pairId: string;
    vpByRound: Record<number, number>;
  }[];
  return Object.fromEntries(lines.map((l) => [l.pairId, l.vpByRound[1]]));
}

describe("voiding a Swiss Pairs match", () => {
  it("credits the table by fault, and every match still shares out 20 VP", async () => {
    const db = await playedRoundOne();
    const { voidPairsMatch } =
      await import("@/db/games/actions/set-board-result");
    const { buildPairVoid } = await import("@/model/pairs-match-void");

    // Table 1's East/West pair (pair 4) was at fault.
    await voidPairsMatch(
      db,
      { section: "A", roundNumber: 1, tableNumber: 1 },
      buildPairVoid("OFFENDER_EW"),
    );

    const vp = await roundOneVp();
    expect(vp.A1).toBeGreaterThan(10);
    expect(vp.A4).toBeLessThan(10);
    expect(vp.A1 + vp.A4).toBe(20);
    // The other two tables are scored only against each other: table 2's
    // +420 beats table 3's +140 on both boards.
    expect(vp.A2).toBeGreaterThan(vp.A5);
    expect(vp.A2 + vp.A5).toBe(20);
    expect(vp.A3 + vp.A6).toBe(20);
  });
});
