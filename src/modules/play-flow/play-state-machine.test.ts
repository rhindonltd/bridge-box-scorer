import { describe, it, expect } from "vitest";
import {
  playReducer,
  playStateFromResolved,
  type PlayState,
  type Schedule,
} from "./play-state-machine";
import type { ResolvedPlayState } from "./play-position";

function round(
  roundNumber: number,
  boards: number[],
  opts: { sitOut?: boolean; confirmed?: boolean; scoreBreak?: boolean } = {},
) {
  return {
    roundNumber,
    tableNumber: 1,
    boards,
    boardStatuses: boards.map((b) => ({
      boardNumber: b,
      status: opts.confirmed ? "CONFIRMED" : "NOT_PLAYED",
    })),
    players: { N: null, S: null, E: null, W: null },
    sitOut: opts.sitOut,
    scoreBreakAfter: opts.scoreBreak,
  };
}

function schedule(
  rounds: ReturnType<typeof round>[],
  opts: { handEntryEnabled?: boolean; teamRoundResults?: boolean } = {},
): Schedule {
  return {
    assignmentId: "A1",
    side: "NS",
    rounds,
    handEntryEnabled: opts.handEntryEnabled,
    teamRoundResults: opts.teamRoundResults,
  };
}

describe("play reducer — score breaks and team results (teams)", () => {
  it("routes to the score break when a round ending one finishes in a teams game", () => {
    const sch = schedule(
      [round(1, [1, 2], { scoreBreak: true }), round(2, [3])],
      {
        teamRoundResults: true,
      },
    );
    const prev: PlayState = {
      state: "boardResults",
      roundIndex: 0,
      boardIndex: 1, // last board of round 0
    };
    const next = playReducer(prev, { type: "boardResultsNext" }, sch);
    expect(next).toEqual({
      state: "scoreBreak",
      roundIndex: 0,
      nextRoundIndex: 1,
    });
  });

  it("goes straight to the move screen after a teams round with no score break", () => {
    const sch = schedule([round(1, [1, 2]), round(2, [3])], {
      teamRoundResults: true,
    });
    const prev: PlayState = {
      state: "boardResults",
      roundIndex: 0,
      boardIndex: 1,
    };
    const next = playReducer(prev, { type: "boardResultsNext" }, sch);
    expect(next).toEqual({ state: "moveInfo", nextRoundIndex: 1 });
  });

  it("continues from the score break to the team results", () => {
    const prev: PlayState = {
      state: "scoreBreak",
      roundIndex: 0,
      nextRoundIndex: 1,
    };
    expect(playReducer(prev, { type: "scoreBreakContinue" }, null)).toEqual({
      state: "roundResults",
      roundIndex: 0,
      nextRoundIndex: 1,
    });
  });

  it("scoreBreakContinue is a no-op outside the score break", () => {
    const prev: PlayState = { state: "roundInfo", roundIndex: 0 };
    expect(playReducer(prev, { type: "scoreBreakContinue" }, null)).toBe(prev);
  });

  it("does not show a score break in a pairs game, even on a flagged round", () => {
    const sch = schedule([
      round(1, [1, 2], { scoreBreak: true }),
      round(2, [3]),
    ]);
    const prev: PlayState = {
      state: "boardResults",
      roundIndex: 0,
      boardIndex: 1,
    };
    const next = playReducer(prev, { type: "boardResultsNext" }, sch);
    expect(next).toEqual({ state: "moveInfo", nextRoundIndex: 1 });
  });

  it("continues from roundResults to the move screen (no hand entry)", () => {
    const sch = schedule([round(1, [1, 2]), round(2, [3])], {
      teamRoundResults: true,
    });
    const prev: PlayState = {
      state: "roundResults",
      roundIndex: 0,
      nextRoundIndex: 1,
    };
    const next = playReducer(prev, { type: "roundResultsContinue" }, sch);
    expect(next).toEqual({ state: "moveInfo", nextRoundIndex: 1 });
  });

  it("continues from roundResults to enterDeals when hand entry is on", () => {
    const sch = schedule([round(1, [1, 2]), round(2, [3])], {
      teamRoundResults: true,
      handEntryEnabled: true,
    });
    const prev: PlayState = {
      state: "roundResults",
      roundIndex: 0,
      nextRoundIndex: 1,
    };
    const next = playReducer(prev, { type: "roundResultsContinue" }, sch);
    expect(next).toEqual({
      state: "enterDeals",
      roundIndex: 0,
      nextRoundIndex: 1,
    });
  });

  it("does not show roundResults for a pairs game (flag off)", () => {
    const sch = schedule([round(1, [1, 2]), round(2, [3])]);
    const prev: PlayState = {
      state: "boardResults",
      roundIndex: 0,
      boardIndex: 1,
    };
    const next = playReducer(prev, { type: "boardResultsNext" }, sch);
    expect(next).toEqual({ state: "moveInfo", nextRoundIndex: 1 });
  });

  it("roundResultsContinue is a no-op outside the roundResults state", () => {
    const sch = schedule([round(1, [1])]);
    const prev: PlayState = { state: "roundInfo", roundIndex: 0 };
    expect(playReducer(prev, { type: "roundResultsContinue" }, sch)).toBe(prev);
  });
  it("roundResultsContinue is a no-op without a schedule", () => {
    const prev: PlayState = {
      state: "roundResults",
      roundIndex: 0,
      nextRoundIndex: 1,
    };
    expect(playReducer(prev, { type: "roundResultsContinue" }, null)).toBe(
      prev,
    );
  });
});

describe("play reducer — optional deal-entry step", () => {
  it("routes to enterDeals when a round's last board finishes and hand entry is on", () => {
    const sch = schedule([round(1, [1, 2]), round(2, [3])], {
      handEntryEnabled: true,
    });
    const prev: PlayState = {
      state: "boardResults",
      roundIndex: 0,
      boardIndex: 1, // last board of round 0
    };
    const next = playReducer(prev, { type: "boardResultsNext" }, sch);
    expect(next).toEqual({
      state: "enterDeals",
      roundIndex: 0,
      nextRoundIndex: 1,
    });
  });

  it("skips enterDeals and shows move info when hand entry is off", () => {
    const sch = schedule([round(1, [1, 2]), round(2, [3])]);
    const prev: PlayState = {
      state: "boardResults",
      roundIndex: 0,
      boardIndex: 1, // last board of round 0
    };
    const next = playReducer(prev, { type: "boardResultsNext" }, sch);
    expect(next).toEqual({ state: "moveInfo", nextRoundIndex: 1 });
  });

  it("completes the game after the last round when hand entry is off", () => {
    const sch = schedule([round(1, [1])]);
    const prev: PlayState = {
      state: "boardResults",
      roundIndex: 0,
      boardIndex: 0, // last board of the only round
    };
    const next = playReducer(prev, { type: "boardResultsNext" }, sch);
    expect(next).toEqual({ state: "gameComplete" });
  });

  it("does NOT route to enterDeals mid-round (advances to next board)", () => {
    const sch = schedule([round(1, [1, 2])]);
    const prev: PlayState = {
      state: "boardResults",
      roundIndex: 0,
      boardIndex: 0, // not the last board
    };
    const next = playReducer(prev, { type: "boardResultsNext" }, sch);
    expect(next).toEqual({
      state: "enterContract",
      roundIndex: 0,
      boardIndex: 1,
    });
  });

  it("dealsContinue advances to the move screen for the next round", () => {
    const sch = schedule([round(1, [1]), round(2, [2])]);
    const prev: PlayState = {
      state: "enterDeals",
      roundIndex: 0,
      nextRoundIndex: 1,
    };
    const next = playReducer(prev, { type: "dealsContinue" }, sch);
    expect(next).toEqual({ state: "moveInfo", nextRoundIndex: 1 });
  });

  it("dealsContinue completes the game after the last round", () => {
    const sch = schedule([round(1, [1])]);
    const prev: PlayState = {
      state: "enterDeals",
      roundIndex: 0,
      nextRoundIndex: 1,
    };
    const next = playReducer(prev, { type: "dealsContinue" }, sch);
    expect(next).toEqual({ state: "gameComplete" });
  });

  it("dealsContinue is a no-op outside the enterDeals state", () => {
    const sch = schedule([round(1, [1])]);
    const prev: PlayState = { state: "roundInfo", roundIndex: 0 };
    const next = playReducer(prev, { type: "dealsContinue" }, sch);
    expect(next).toBe(prev);
  });

  it("a sit-out round skips deal entry entirely", () => {
    const sch = schedule([round(1, [1], { sitOut: true }), round(2, [2])]);
    const prev: PlayState = { state: "roundInfo", roundIndex: 0 };
    const next = playReducer(prev, { type: "sitOutContinue" }, sch);
    // Straight to the move screen for the next round — no enterDeals.
    expect(next).toEqual({ state: "moveInfo", nextRoundIndex: 1 });
  });
});

describe("play reducer — null-schedule guards", () => {
  it("submit is a no-op when no schedule is loaded", () => {
    const prev: PlayState = {
      state: "enterContract",
      roundIndex: 0,
      boardIndex: 0,
    };
    const next = playReducer(prev, { type: "submit", boardNumber: 1 }, null);
    expect(next).toBe(prev);
  });

  it("dealsContinue is a no-op when no schedule is loaded", () => {
    const prev: PlayState = {
      state: "enterDeals",
      roundIndex: 0,
      nextRoundIndex: 1,
    };
    const next = playReducer(prev, { type: "dealsContinue" }, null);
    expect(next).toBe(prev);
  });
});

describe("opening-lead and result carry-through", () => {
  const rounds = [round(1, [1, 2])];
  function resolvedAt(
    position: Extract<
      ResolvedPlayState["phase"],
      { kind: "round" }
    >["position"],
  ): ResolvedPlayState {
    return {
      assignmentId: "A1",
      side: "NS",
      rounds,
      phase: { kind: "round", roundIndex: 0, position },
    } as ResolvedPlayState;
  }
  it("resumes waiting with the submitted result and lead", () => {
    expect(
      playStateFromResolved(
        resolvedAt({
          at: "waitingConfirmation",
          boardNumber: 2,
          result: "3NTN=",
          lead: "SA",
        }),
      ),
    ).toEqual({
      state: "waiting",
      roundIndex: 0,
      boardIndex: 1,
      result: "3NTN=",
      lead: "SA",
    });
  });
  it("resumes waiting without a result or lead when none were recorded", () => {
    expect(
      playStateFromResolved(
        resolvedAt({ at: "waitingConfirmation", boardNumber: 1 }),
      ),
    ).toEqual({ state: "waiting", roundIndex: 0, boardIndex: 0 });
  });
  it("resumes a mismatch with both sides' leads", () => {
    expect(
      playStateFromResolved(
        resolvedAt({
          at: "mismatch",
          boardNumber: 1,
          nsBoardNumber: 1,
          nsResult: "3NTN=",
          nsLead: "SA",
          ewBoardNumber: 1,
          ewResult: "3NTN+1",
          ewLead: "HK",
        }),
      ),
    ).toMatchObject({ state: "mismatch", nsLead: "SA", ewLead: "HK" });
  });
  it("resumes a mismatch without leads when none were recorded", () => {
    const state = playStateFromResolved(
      resolvedAt({
        at: "mismatch",
        boardNumber: 1,
        nsBoardNumber: 1,
        nsResult: "3NTN=",
        ewBoardNumber: 1,
        ewResult: "3NTN+1",
      }),
    );
    expect(state).not.toHaveProperty("nsLead");
    expect(state).not.toHaveProperty("ewLead");
  });
  it("submit carries the result and lead into waiting", () => {
    const prev: PlayState = {
      state: "enterContract",
      roundIndex: 0,
      boardIndex: 0,
    };
    expect(
      playReducer(
        prev,
        { type: "submit", boardNumber: 1, result: "3NTN=", lead: "SA" },
        schedule(rounds),
      ),
    ).toEqual({
      state: "waiting",
      roundIndex: 0,
      boardIndex: 0,
      result: "3NTN=",
      lead: "SA",
    });
  });
  it("submit without a result or lead omits them", () => {
    const prev: PlayState = {
      state: "enterContract",
      roundIndex: 0,
      boardIndex: 0,
    };
    expect(
      playReducer(prev, { type: "submit", boardNumber: 1 }, schedule(rounds)),
    ).toEqual({ state: "waiting", roundIndex: 0, boardIndex: 0 });
  });
  it("boardMismatch carries both sides' leads", () => {
    const prev: PlayState = { state: "waiting", roundIndex: 0, boardIndex: 0 };
    const next = playReducer(
      prev,
      {
        type: "boardMismatch",
        roundNumber: 1,
        tableNumber: 1,
        nsBoardNumber: 1,
        nsResult: "3NTN=",
        nsLead: "SA",
        ewBoardNumber: 1,
        ewResult: "3NTN+1",
        ewLead: "HK",
      },
      schedule(rounds),
    );
    expect(next).toMatchObject({
      state: "mismatch",
      nsLead: "SA",
      ewLead: "HK",
    });
  });
});

describe("play reducer — the server's verdict on a board", () => {
  const sch = schedule([round(1, [1, 2]), round(2, [3, 4])]);
  const waiting: PlayState = { state: "waiting", roundIndex: 0, boardIndex: 1 };
  const clash: PlayState = {
    state: "mismatch",
    roundIndex: 0,
    boardIndex: 1,
    nsBoardNumber: 2,
    nsResult: "3NTN=",
    ewBoardNumber: 2,
    ewResult: "4SN=",
  };
  const confirmed = (over: Partial<Record<string, number>> = {}) => ({
    type: "boardConfirmed" as const,
    roundNumber: 1,
    tableNumber: 1,
    boardNumber: 2,
    ...over,
  });
  const mismatch = (over: Partial<Record<string, number>> = {}) => ({
    type: "boardMismatch" as const,
    roundNumber: 1,
    tableNumber: 1,
    nsBoardNumber: 2,
    nsResult: "3NTN=",
    ewBoardNumber: 2,
    ewResult: "4SN=",
    ...over,
  });

  it.each([
    ["waiting", waiting],
    ["looking at a clash", clash],
  ])("boardConfirmed shows the board's results to a seat %s", (_, prev) => {
    expect(playReducer(prev, confirmed(), sch)).toEqual({
      state: "boardResults",
      roundIndex: 0,
      boardIndex: 1,
    });
  });

  it.each([
    ["a seat not waiting", { state: "roundInfo", roundIndex: 0 }, confirmed()],
    ["another round", waiting, confirmed({ roundNumber: 2 })],
    ["another table", waiting, confirmed({ tableNumber: 9 })],
    ["another board", waiting, confirmed({ boardNumber: 1 })],
  ] as const)("boardConfirmed is ignored for %s", (_, prev, action) => {
    expect(playReducer(prev as PlayState, action, sch)).toBe(prev);
  });

  it("boardMismatch shows the clash to a seat waiting on that round's table", () => {
    expect(playReducer(waiting, mismatch(), sch)).toEqual({
      state: "mismatch",
      roundIndex: 0,
      boardIndex: 1,
      nsBoardNumber: 2,
      nsResult: "3NTN=",
      ewBoardNumber: 2,
      ewResult: "4SN=",
    });
  });

  it.each([
    ["a seat not waiting", { state: "roundInfo", roundIndex: 0 }, mismatch()],
    ["a seat already on the clash", clash, mismatch()],
    ["another round", waiting, mismatch({ roundNumber: 2 })],
    ["another table", waiting, mismatch({ tableNumber: 9 })],
  ] as const)("boardMismatch is ignored for %s", (_, prev, action) => {
    expect(playReducer(prev as PlayState, action, sch)).toBe(prev);
  });

  it.each([
    ["boardConfirmed", confirmed()],
    ["boardMismatch", mismatch()],
  ] as const)(
    "%s changes nothing with no schedule, or when the round has vanished",
    (_, action) => {
      expect(playReducer(waiting, action, null)).toBe(waiting);
      expect(playReducer(waiting, action, schedule([]))).toBe(waiting);
    },
  );
});
