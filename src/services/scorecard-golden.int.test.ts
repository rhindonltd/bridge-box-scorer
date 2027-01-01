// @vitest-environment node
/**
 * Golden outputs for the personal scorecard.
 *
 * Every scenario seeds a real game on real SQLite (the same seeder the journeys
 * use, and the real actions for rulings), builds the scorecard for EVERY seat
 * with `buildPairScorecard`, and compares the whole result with a checked-in
 * file under `__golden__/scorecard/`. The files were written from the
 * implementation as it stood before the scorecard's per-board queries were
 * merged (Task 5), so a change that alters any figure, in any scenario, for any
 * seat, fails here. Bridge scoring must not change with how the rows are read.
 *
 * To accept a deliberate change to a figure (never a refactor), review the diff
 * and run `npx vitest run src/services/scorecard-golden.int.test.ts -u`.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { and, asc, eq } from "drizzle-orm";
import { loadMovementCatalog } from "@/db/test/route-fixture";
import { requireGameDb } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import {
  cancelBoardResult,
  confirmBoardResult,
  overrideBoardResult,
  setBoardSeatsSwapped,
} from "@/db/games/actions/set-board-result";
import {
  seedGame,
  type SeedGameOptions,
  type SeedGameResult,
} from "@/scripts/e2e/seed-game";
import { buildPairScorecard } from "@/services/scorecard-service";
import {
  commitNextSwissRound,
  previewNextSwissRound,
} from "@/services/draw-swiss-round-service";
import type { BoardOutcome } from "@/model/score";

type Db = ReturnType<typeof requireGameDb>;

/** A board row's key, as the ruling actions take it. */
async function boardKeys(db: Db, limit = 40) {
  return (
    await db
      .select({
        section: boards.section,
        roundNumber: boards.roundNumber,
        tableNumber: boards.tableNumber,
        boardNumber: boards.boardNumber,
      })
      .from(boards)
      .orderBy(
        asc(boards.roundNumber),
        asc(boards.tableNumber),
        asc(boards.boardNumber),
      )
  ).slice(0, limit);
}

/** Director rulings of every kind, each on a different board. */
async function applyRulings(game: SeedGameResult) {
  const db = requireGameDb(game.gameId);
  const keys = await boardKeys(db);
  const at = (i: number) => keys[i];
  // An artificial adjusted score, a plain correction, a weighted assigned
  // score, a cancelled (fouled) board, and one played the wrong way round.
  await overrideBoardResult(db, at(0), "A60/40" as BoardOutcome);
  await overrideBoardResult(db, at(1), "4SN=" as BoardOutcome);
  await overrideBoardResult(db, at(2), "W80*3NTN=;20*3NTN+1" as BoardOutcome);
  await cancelBoardResult(db, at(5), "A50/50" as BoardOutcome);
  await setBoardSeatsSwapped(db, at(6), true);
  await overrideBoardResult(db, at(7), "A40/60" as BoardOutcome);
}

/** Draw and play a second Swiss round, so the standings carry round VPs. */
async function playSecondSwissRound(game: SeedGameResult) {
  const preview = await previewNextSwissRound(game.gameId, "A");
  if (!preview.ok) throw new Error(`draw refused: ${preview.reason}`);
  const committed = await commitNextSwissRound(
    game.gameId,
    "A",
    preview.seating,
    preview.sitOutPairId,
    preview.halfMatch,
  );
  if (!committed.ok) throw new Error(`commit refused: ${committed.reason}`);

  const db = requireGameDb(game.gameId);
  const results = ["3NTN=", "4SN+1", "4HS=", "3NTN-1", "2SE="];
  const open = await db
    .select()
    .from(boards)
    .where(and(eq(boards.roundNumber, 2), eq(boards.status, "NOT_PLAYED")));
  for (const row of open) {
    await confirmBoardResult(
      db,
      row,
      results[(row.tableNumber + row.boardNumber) % results.length] as never,
    );
  }
}

interface Scenario {
  name: string;
  /** What the scenario is checking (for the reader). */
  about: string;
  seed: SeedGameOptions;
  after?: (game: SeedGameResult) => Promise<void>;
  /** Whether any seat has a scorecard (a teams game has none). */
  hasScorecards?: boolean;
  /** Whether every scorecard is empty (no board has been played). */
  allEmpty?: boolean;
  /** Whether some scorecard should carry Swiss round VPs. */
  hasRoundVps?: boolean;
}

const MITCHELL = { scoring: "MP", tables: 5, rounds: 5, boardsPerRound: 2 };

const SCENARIOS: Scenario[] = [
  {
    name: "mp-full",
    about: "a complete Mitchell scored by matchpoints",
    seed: { ...MITCHELL, scoring: "MP", play: "all" },
  },
  {
    name: "mp-partial",
    about: "half the rounds played: later boards are simply absent",
    seed: { ...MITCHELL, scoring: "MP", play: "partial" },
  },
  {
    name: "mp-held-back",
    about: "two boards left unplayed in an otherwise complete game",
    seed: {
      ...MITCHELL,
      scoring: "MP",
      play: "all",
      holdBack: ["1@1", "4@2"],
    },
  },
  {
    name: "ximp-full",
    about: "a complete Mitchell scored by Cross-IMPs",
    seed: { ...MITCHELL, scoring: "XIMP", play: "all" },
  },
  {
    name: "mp-recommended-four-tables",
    about: "the movement the setup screen offers for an even field",
    seed: {
      scoring: "MP",
      tables: 4,
      movement: "recommended",
      play: "all",
    },
  },
  {
    name: "mp-two-sections-combined",
    about: "two sections ranked together: each board is scored against both",
    seed: {
      scoring: "MP",
      tables: 3,
      rounds: 3,
      boardsPerRound: 2,
      play: "all",
      scenario: { sections: 2 },
    },
  },
  {
    name: "mp-two-sections-separate",
    about: "two sections ranked apart: each board is scored in its section",
    seed: {
      scoring: "MP",
      tables: 3,
      rounds: 3,
      boardsPerRound: 2,
      play: "all",
      combinedRanking: false,
      scenario: { sections: 2 },
    },
  },
  {
    name: "mp-withdrawal-average",
    about: "a pair withdraws in round 3; its missed boards score as average",
    seed: {
      ...MITCHELL,
      scoring: "MP",
      play: "partial",
      finish: true,
      scenario: {
        withdraw: ["A1NS@3"],
        treatment: { A1NS: "AVERAGE" },
      },
    },
  },
  {
    name: "mp-withdrawal-removed",
    about: "a pair withdraws in round 3; its missed boards are removed",
    seed: {
      ...MITCHELL,
      scoring: "MP",
      play: "partial",
      finish: true,
      scenario: {
        withdraw: ["A1NS@3"],
        treatment: { A1NS: "REMOVED" },
      },
    },
  },
  {
    name: "mp-late-arrival",
    about: "a pair arrives late: its earlier boards are absent",
    seed: {
      ...MITCHELL,
      scoring: "MP",
      play: "partial",
      finish: true,
      scenario: { expectedLate: ["A3EW"], lateArrive: ["A3EW"] },
    },
  },
  {
    name: "mp-expected-late-never-arrives",
    about: "a seat stays empty: the boards against it are scored as absent",
    seed: {
      ...MITCHELL,
      scoring: "MP",
      play: "all",
      scenario: { expectedLate: ["A3EW"] },
    },
  },
  {
    name: "mp-handover",
    about: "a substitute pair takes over a seat part-way through",
    seed: {
      ...MITCHELL,
      scoring: "MP",
      play: "partial",
      finish: true,
      // Distinct results on boards played after the handover, so the seat's
      // figures differ from the same game without one.
      outcomes: { "5": "6NTN=", "6": "PASS" },
      scenario: { handover: ["A2NS"] },
    },
  },
  {
    name: "mp-rulings",
    about:
      "adjusted, corrected, weighted, cancelled and played-reversed boards",
    seed: { ...MITCHELL, scoring: "MP", play: "all" },
    after: applyRulings,
  },
  {
    name: "ximp-rulings",
    about: "the same rulings under Cross-IMPs",
    seed: { ...MITCHELL, scoring: "XIMP", play: "all" },
    after: applyRulings,
  },
  {
    name: "swiss-mp-round-one",
    about: "Swiss Pairs (matchpoints to VPs) after the first round",
    seed: {
      scoring: "SWISS_PAIRS_MP",
      tables: 4,
      rounds: 3,
      boardsPerRound: 2,
      play: "all",
    },
    hasRoundVps: true,
  },
  {
    name: "swiss-mp-two-rounds",
    about: "Swiss Pairs with a second round drawn and played",
    seed: {
      scoring: "SWISS_PAIRS_MP",
      tables: 4,
      rounds: 3,
      boardsPerRound: 2,
      play: "all",
    },
    after: playSecondSwissRound,
    hasRoundVps: true,
  },
  {
    name: "swiss-ximp-round-one",
    about: "Swiss Pairs (Cross-IMPs to VPs) after the first round",
    seed: {
      scoring: "SWISS_PAIRS_XIMP",
      tables: 4,
      rounds: 3,
      boardsPerRound: 2,
      play: "all",
    },
    hasRoundVps: true,
  },
  {
    name: "swiss-sit-out",
    about: "an odd Swiss field: one seat is empty and a pair sits out",
    seed: {
      scoring: "SWISS_PAIRS_MP",
      tables: 3,
      rounds: 3,
      boardsPerRound: 2,
      sitOut: ["A3EW"],
      play: "all",
    },
    hasRoundVps: true,
  },
  {
    name: "teams-have-no-scorecard",
    about: "a teams game has no personal scorecard",
    seed: {
      scoring: "TEAMS_IMP_VP",
      tables: 3,
      boardsPerRound: 2,
      play: "all",
    },
    hasScorecards: false,
  },
  {
    name: "not-started-scorecards-are-empty",
    about: "a game that has not started: a scorecard with no boards yet",
    seed: { ...MITCHELL, scoring: "MP", scenario: { prestart: true } },
    allEmpty: true,
  },
];

/** A seat nobody holds, to pin the answer for an unknown seat. */
const UNKNOWN_SEAT = "Z9NS";

describe("personal scorecard: golden outputs", () => {
  beforeAll(async () => {
    await loadMovementCatalog();
  });

  it.each(SCENARIOS)("$name: $about", async (scenario) => {
    const game = await seedGame(scenario.seed);
    await scenario.after?.(game);
    const db = requireGameDb(game.gameId);

    // Every seat that ever played (including a withdrawn one) and a stranger.
    const seats = [
      ...new Set([
        ...Object.keys(game.seats),
        ...game.withdrawnSeats,
        UNKNOWN_SEAT,
      ]),
    ].sort();
    const scorecards: Record<string, unknown> = {};
    for (const seat of seats) {
      scorecards[seat] = await buildPairScorecard(db, game.gameId, seat);
    }

    // The scenario really exercised what it says it does.
    const present = Object.values(scorecards).filter((s) => s !== null);
    expect(scorecards[UNKNOWN_SEAT]).toBeNull();
    if (scenario.hasScorecards === false) {
      expect(present).toEqual([]);
    } else {
      expect(present.length).toBeGreaterThan(0);
    }
    if (scenario.allEmpty) {
      expect(
        present.every((s) => (s as { boards: unknown[] }).boards.length === 0),
      ).toBe(true);
    } else if (scenario.hasScorecards !== false) {
      expect(
        present.some((s) => (s as { boards: unknown[] }).boards.length > 0),
      ).toBe(true);
    }
    if (scenario.hasRoundVps) {
      expect(
        present.some((s) => (s as { roundVps: unknown }).roundVps !== null),
      ).toBe(true);
    }

    await expect(
      JSON.stringify(scorecards, null, 2) + "\n",
    ).toMatchFileSnapshot(`./__golden__/scorecard/${scenario.name}.json`);
  });
});
