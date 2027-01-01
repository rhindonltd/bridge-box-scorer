// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("server-only", () => ({}));

const m = vi.hoisted(() => ({
  findGameById: vi.fn(),
  getSchedule: vi.fn(),
  findSections: vi.fn(),
  getRuledInstancesByBoard: vi.fn(),
  scoreBoard: vi.fn(),
  getCombination: vi.fn(),
  scoreGame: vi.fn(),
}));

vi.mock("@/db/game-index/queries/find-game-by-id", () => ({
  findGameById: m.findGameById,
}));
vi.mock("@/db/games/queries/find-sections", () => ({
  findSections: m.findSections,
}));
vi.mock("@/services/board-service", () => ({
  getRuledInstancesByBoard: m.getRuledInstancesByBoard,
}));
vi.mock("@/services/schedule-service", () => ({
  getSchedule: m.getSchedule,
}));
vi.mock("@/services/leaderboard-service", () => ({
  scoreGame: m.scoreGame,
}));
vi.mock("@/modules/scoring/traveller/score-traveller", () => ({
  scoreBoard: m.scoreBoard,
}));
vi.mock("@/modules/scoring/plugins/registry", () => ({
  getCombination: m.getCombination,
}));

import { buildPairScorecard } from "./scorecard-service";

const db = {} as never;

function instance(
  ns: string,
  ew: string,
  roundNumber = 1,
  currentResult: string | null = "3NTN=",
) {
  return { roundNumber, ns, ew, currentResult };
}

/** What the batch read returns when only board 1 has rows. */
function boardOne(...instances: ReturnType<typeof instance>[]) {
  return new Map([[1, instances]]);
}

function game(overrides: Record<string, unknown> = {}) {
  return {
    gameType: "PAIRS",
    scoringType: "MP",
    eventFormat: "STANDARD",
    combinedRanking: true,
    ...overrides,
  };
}

function schedule(
  rounds: { roundNumber: number; boards: number[]; sitOut?: boolean }[],
) {
  return { assignmentId: "A1NS", rounds };
}

beforeEach(() => {
  vi.resetAllMocks();
  m.findGameById.mockResolvedValue(game());
  m.findSections.mockResolvedValue([{ section: "A" }]);
  m.getCombination.mockImplementation(() => ({ perBoard: "MP" }));
  m.getSchedule.mockResolvedValue(schedule([{ roundNumber: 1, boards: [1] }]));
  m.getRuledInstancesByBoard.mockResolvedValue(
    boardOne(instance("A1NS", "A1EW")),
  );
  // No adjusted figures by default, so a board falls back to its own score.
  m.scoreGame.mockResolvedValue({
    adjustedBoards: [],
    overall: null,
    sections: [],
  });
  m.scoreBoard.mockReturnValue({
    lines: [
      {
        nsId: "A1NS",
        ewId: "A1EW",
        score: 400,
        nsMatchPoints: 1,
        ewMatchPoints: 0,
        maxMatchPoints: 1,
      },
    ],
  });
});

describe("buildPairScorecard (mocked collaborators)", () => {
  it("returns null when the game does not exist", async () => {
    m.findGameById.mockResolvedValue(null);
    expect(await buildPairScorecard(db, "g", "A1NS")).toBeNull();
  });

  it("skips sit-out rounds", async () => {
    m.getSchedule.mockResolvedValue(
      schedule([
        { roundNumber: 1, boards: [], sitOut: true },
        { roundNumber: 2, boards: [1] },
      ]),
    );
    m.getRuledInstancesByBoard.mockResolvedValue(
      boardOne(instance("A1NS", "A1EW", 2)),
    );
    const card = await buildPairScorecard(db, "g", "A1NS");
    // One read, for the boards of the rounds actually played.
    expect(m.getRuledInstancesByBoard).toHaveBeenCalledTimes(1);
    expect(m.getRuledInstancesByBoard.mock.calls[0][1]).toEqual([1]);
    expect(card!.boards.map((b) => b.roundNumber)).toEqual([2]);
  });

  it("reads every board the pair plays in a single call", async () => {
    m.getSchedule.mockResolvedValue(
      schedule([
        { roundNumber: 1, boards: [1, 2] },
        { roundNumber: 2, boards: [3, 4] },
      ]),
    );
    m.getRuledInstancesByBoard.mockResolvedValue(
      new Map([
        [1, [instance("A1NS", "A1EW", 1)]],
        [2, [instance("A1NS", "A1EW", 1)]],
        [3, [instance("A1NS", "A1EW", 2)]],
        [4, [instance("A1NS", "A1EW", 2)]],
      ]),
    );

    const card = await buildPairScorecard(db, "g", "A1NS");

    expect(m.getRuledInstancesByBoard).toHaveBeenCalledTimes(1);
    expect(m.getRuledInstancesByBoard.mock.calls[0][1]).toEqual([1, 2, 3, 4]);
    expect(card!.boards.map((b) => b.boardNumber)).toEqual([1, 2, 3, 4]);
  });

  it("skips a scheduled board that has no rows at all", async () => {
    // A ruling can leave a board with no line to show (every copy removed).
    m.getSchedule.mockResolvedValue(
      schedule([{ roundNumber: 1, boards: [1, 2] }]),
    );
    m.getRuledInstancesByBoard.mockResolvedValue(
      new Map([[1, [instance("A1NS", "A1EW")]]]),
    );

    const card = await buildPairScorecard(db, "g", "A1NS");

    expect(card!.boards.map((b) => b.boardNumber)).toEqual([1]);
  });

  it("reads only the pair's own section when sections are ranked apart", async () => {
    m.findSections.mockResolvedValue([{ section: "A" }, { section: "B" }]);
    m.findGameById.mockResolvedValue(game({ combinedRanking: false }));
    m.getSchedule.mockResolvedValue({
      assignmentId: "B1NS",
      rounds: [{ roundNumber: 1, boards: [1] }],
    });

    await buildPairScorecard(db, "g", "B1NS");

    expect(m.getRuledInstancesByBoard.mock.calls[0][2]).toEqual({
      section: "B",
    });
  });

  it("skips a board when the scored traveller has no line for the pair", async () => {
    m.scoreBoard.mockReturnValue({ lines: [] });
    const card = await buildPairScorecard(db, "g", "A1NS");
    expect(card!.boards).toEqual([]);
  });

  it("keeps a null score and defaults missing matchpoints to 0", async () => {
    m.scoreBoard.mockReturnValue({
      lines: [{ nsId: "A1NS", ewId: "A1EW", score: null }],
    });
    const card = await buildPairScorecard(db, "g", "A1NS");
    expect(card!.boards[0].score).toBeNull();
    expect(card!.boards[0].matchpoints).toEqual({ value: 0, max: 0 });
  });

  it("normalises a zero score for EW to 0 rather than -0 and uses EW matchpoints", async () => {
    m.getSchedule.mockResolvedValue({
      assignmentId: "A1EW",
      rounds: [{ roundNumber: 1, boards: [1] }],
    });
    m.scoreBoard.mockReturnValue({
      lines: [
        {
          nsId: "A1NS",
          ewId: "A1EW",
          score: 0,
          nsMatchPoints: 0,
          ewMatchPoints: 3,
          maxMatchPoints: 4,
        },
      ],
    });
    const card = await buildPairScorecard(db, "g", "A1EW");
    expect(Object.is(card!.boards[0].score, 0)).toBe(true);
    expect(card!.boards[0].side).toBe("EW");
    expect(card!.boards[0].matchpoints).toEqual({ value: 3, max: 4 });
  });

  it("carries cross-IMPs for NS and EW, defaulting to 0", async () => {
    m.getCombination.mockReturnValue({ perBoard: "XIMP" });
    m.scoreBoard.mockReturnValue({
      lines: [
        {
          nsId: "A1NS",
          ewId: "A1EW",
          score: 10,
          nsCrossImps: 2,
          ewCrossImps: -2,
        },
      ],
    });
    const ns = await buildPairScorecard(db, "g", "A1NS");
    expect(ns!.boards[0].crossImps).toBe(2);

    m.getSchedule.mockResolvedValue({
      assignmentId: "A1EW",
      rounds: [{ roundNumber: 1, boards: [1] }],
    });
    const ew = await buildPairScorecard(db, "g", "A1EW");
    expect(ew!.boards[0].crossImps).toBe(-2);

    m.scoreBoard.mockReturnValue({
      lines: [{ nsId: "A1NS", ewId: "A1EW", score: 10 }],
    });
    const none = await buildPairScorecard(db, "g", "A1EW");
    expect(none!.boards[0].crossImps).toBe(0);
  });

  it("drops traveller lines without a result before scoring", async () => {
    m.getRuledInstancesByBoard.mockResolvedValue(
      boardOne(instance("A1NS", "A1EW"), instance("A2NS", "A2EW", 1, null)),
    );
    await buildPairScorecard(db, "g", "A1NS");
    const traveller = m.scoreBoard.mock.calls[0][0];
    expect(traveller.lines).toHaveLength(1);
  });

  describe("adjusted board scores (D5)", () => {
    it("shows the matchpoints and top the standings counted", async () => {
      m.scoreGame.mockResolvedValue({
        adjustedBoards: [
          { field: "g", boardNumber: 1, pairId: "A1NS", value: 3, top: 4 },
          { field: "g", boardNumber: 1, pairId: "A1EW", value: 1, top: 4 },
        ],
        overall: null,
        sections: [],
      });
      const card = await buildPairScorecard(db, "g", "A1NS");
      expect(card!.boards[0].matchpoints).toEqual({ value: 3, max: 4 });
      // The raw score still comes from the board itself.
      expect(card!.boards[0].score).toBe(400);
    });

    it("defaults a missing top to 0", async () => {
      m.scoreGame.mockResolvedValue({
        adjustedBoards: [
          { field: "g", boardNumber: 1, pairId: "A1NS", value: 2 },
        ],
        overall: null,
        sections: [],
      });
      const card = await buildPairScorecard(db, "g", "A1NS");
      expect(card!.boards[0].matchpoints).toEqual({ value: 2, max: 0 });
    });

    it("shows the cross-IMPs the standings counted", async () => {
      m.getCombination.mockReturnValue({ perBoard: "XIMP" });
      m.scoreGame.mockResolvedValue({
        adjustedBoards: [
          { field: "g", boardNumber: 1, pairId: "A1NS", value: 4.5 },
        ],
        overall: null,
        sections: [],
      });
      const card = await buildPairScorecard(db, "g", "A1NS");
      expect(card!.boards[0].crossImps).toBe(4.5);
    });

    it("reads the pair's own section when sections are ranked separately", async () => {
      m.findGameById.mockResolvedValue(game({ combinedRanking: false }));
      m.findSections.mockResolvedValue([{ section: "A" }, { section: "B" }]);
      m.scoreGame.mockResolvedValue({
        adjustedBoards: [
          // The combined field is ignored; only section A's figure counts.
          { field: "g", boardNumber: 1, pairId: "A1NS", value: 9, top: 9 },
          { field: "A", boardNumber: 1, pairId: "A1NS", value: 2, top: 4 },
        ],
        overall: null,
        sections: [],
      });
      const card = await buildPairScorecard(db, "g", "A1NS");
      expect(card!.boards[0].matchpoints).toEqual({ value: 2, max: 4 });
    });
  });

  describe("Swiss round VPs", () => {
    const swissLine = {
      pairId: "A1NS",
      vpByRound: { 2: 9.5, 1: 12 },
    };
    const swissBoard = (lines: unknown[]) => ({
      overallScore: { type: "PAIR_SWISS_VP", lines },
    });

    beforeEach(() => {
      m.findGameById.mockResolvedValue(game({ eventFormat: "SWISS" }));
    });

    it("reads the combined leaderboard, sorted by round, with opponents", async () => {
      m.scoreGame.mockResolvedValue({
        adjustedBoards: [],
        overall: swissBoard([{ other: 1 }, swissLine]),
        sections: [],
      });
      const card = await buildPairScorecard(db, "g", "A1NS");
      expect(card!.roundVps).toEqual([
        { roundNumber: 1, opponentId: "A1EW", vp: 12 },
        { roundNumber: 2, opponentId: null, vp: 9.5 },
      ]);
    });

    it("reads the pair's own section when sections are ranked separately", async () => {
      m.findGameById.mockResolvedValue(
        game({ eventFormat: "SWISS", combinedRanking: false }),
      );
      m.findSections.mockResolvedValue([{ section: "A" }, { section: "B" }]);
      m.scoreGame.mockResolvedValue({
        adjustedBoards: [],
        overall: swissBoard([]),
        sections: [
          { section: "B", ...swissBoard([]) },
          { section: "A", ...swissBoard([swissLine]) },
        ],
      });
      const card = await buildPairScorecard(db, "g", "A1NS");
      expect(card!.roundVps).toHaveLength(2);
    });

    it("falls back to the section board when there is no combined leaderboard", async () => {
      m.scoreGame.mockResolvedValue({
        adjustedBoards: [],
        overall: null,
        sections: [{ section: "A", ...swissBoard([swissLine]) }],
      });
      const card = await buildPairScorecard(db, "g", "A1NS");
      expect(card!.roundVps).toHaveLength(2);
    });

    it("is empty when there is no leaderboard at all", async () => {
      m.scoreGame.mockResolvedValue({
        adjustedBoards: [],
        overall: null,
        sections: [],
      });
      const card = await buildPairScorecard(db, "g", "A1NS");
      expect(card!.roundVps).toEqual([]);
    });

    it("is empty when the leaderboard is not a Swiss VP table", async () => {
      m.scoreGame.mockResolvedValue({
        adjustedBoards: [],
        overall: { overallScore: { type: "PAIR_MP", lines: [] } },
        sections: [],
      });
      const card = await buildPairScorecard(db, "g", "A1NS");
      expect(card!.roundVps).toEqual([]);
    });

    it("is empty when the pair has no line, or its line has no VPs", async () => {
      m.scoreGame.mockResolvedValue({
        adjustedBoards: [],
        overall: swissBoard([{ pairId: "other", vpByRound: {} }]),
        sections: [],
      });
      expect((await buildPairScorecard(db, "g", "A1NS"))!.roundVps).toEqual([]);

      m.scoreGame.mockResolvedValue({
        adjustedBoards: [],
        overall: swissBoard([{ pairId: "A1NS" }]),
        sections: [],
      });
      expect((await buildPairScorecard(db, "g", "A1NS"))!.roundVps).toEqual([]);
    });
  });
});
