import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const mockUseSWR = vi.fn();
const mockMutate = vi.fn();
vi.mock("swr", () => ({
  default: (...args: unknown[]) => mockUseSWR(...args),
  mutate: (...args: unknown[]) => mockMutate(...args),
}));

const socketOn = vi.fn();
const socketOff = vi.fn();
const socketEmit = vi.fn();
const mockEmitWithAck = vi.fn();
vi.mock("@/lib/client/socket", () => ({
  getSocket: () => ({ on: socketOn, off: socketOff, emit: socketEmit }),
  emitWithAck: (...args: unknown[]) => mockEmitWithAck(...args),
}));

vi.mock("@/lib/client/fetcher", () => ({ fetcher: vi.fn() }));

const mockGetPlayerToken = vi.fn();
vi.mock("@/lib/client/player-token", () => ({
  getPlayerToken: (...args: unknown[]) => mockGetPlayerToken(...args),
}));

import { usePlayFlow } from "./use-play-flow";
import { playStateFromResolved } from "@/modules/play-flow";
import { SocketEvents } from "../../../../../socket/socket-events";
import type {
  ResolvedPlayState,
  WithinRoundPosition,
} from "@/modules/play-flow";

/** A materialized round, defaulting to table 1 and NOT_PLAYED boards. */
function round(
  roundNumber: number,
  boards: number[],
  opts: { sitOut?: boolean; confirmed?: boolean } = {},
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
  };
}

/** A `round` phase at `roundIndex`, entering `boardNumber` (the common case). */
function enteringPhase(
  roundIndex: number,
  boardNumber: number,
): ResolvedPlayState["phase"] {
  const position: WithinRoundPosition = { at: "entering", boardNumber };
  return { kind: "round", roundIndex, position };
}

/**
 * Set the resolved play state the SWR fetch returns. The hook derives the
 * INITIAL play state from `phase`; forward progression from there is driven by
 * the reducer + socket events, so most flow tests start on an `entering` round
 * phase and then dispatch.
 */
function withResolved(resolved: unknown) {
  lastResolved = resolved as ResolvedPlayState | undefined;
  mockUseSWR.mockReturnValue({ data: resolved, mutate: mockRefreshResolved });
}
/** The play state the last {@link withResolved} gave. */
let lastResolved: ResolvedPlayState | undefined;
/**
 * The server's next answer for the seat, as a fresh read brings it: the same
 * rounds with `boards` now given `status` (a confirmation or a ruling).
 */
function serverSettles(
  rerender: () => void,
  boards: number[],
  status = "CONFIRMED",
) {
  const current = lastResolved!;
  withResolved({
    ...current,
    rounds: current.rounds.map((r) => ({
      ...r,
      boardStatuses: r.boardStatuses.map((b) =>
        boards.includes(b.boardNumber) ? { ...b, status } : b,
      ),
    })),
  });
  act(() => rerender());
}
/** The server's next answer: both pairs' entries for a board disagree. */
function serverSeesClash(
  rerender: () => void,
  clash: Omit<Extract<WithinRoundPosition, { at: "mismatch" }>, "at">,
  roundIndex = 0,
) {
  withResolved({
    ...lastResolved!,
    phase: {
      kind: "round",
      roundIndex,
      position: { at: "mismatch", ...clash },
    },
  });
  act(() => rerender());
}
/** Deliver a `game:changed` notification to the hook's listeners. */
function notify(payload: object) {
  for (const [event, handler] of socketOn.mock.calls) {
    if (event === SocketEvents.GAME_CHANGED) {
      act(() => (handler as (p: object) => void)({ gameId: "g1", ...payload }));
    }
  }
}
/** Longer than the coalescing window of `useLiveGameData`. */
const AFTER_WINDOW_MS = 150;
const waitPastWindow = () =>
  act(() => new Promise((r) => setTimeout(r, AFTER_WINDOW_MS)));

/** The SWR `mutate` (revalidate) returned for the play-state key. */
const mockRefreshResolved = vi.fn();

/** Convenience: a resolved state on round 0, entering its first board. */
function withEnteringRound(rounds: ReturnType<typeof round>[], roundIndex = 0) {
  const first = rounds[roundIndex].boards[0];
  withResolved({
    assignmentId: "A1",
    side: "NS",
    rounds,
    phase: enteringPhase(roundIndex, first),
  });
}

/** Simulate the play-state fetch failing with a given HTTP status. */
function withResolvedError(status: number) {
  const error = Object.assign(new Error("fetch failed"), { status });
  mockUseSWR.mockReturnValue({
    data: undefined,
    error,
    mutate: mockRefreshResolved,
  });
}

describe("usePlayFlow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetPlayerToken.mockReturnValue({
      startingPosition: "A1NS",
      token: "tok-1",
    });
    // The server accepts every submission unless a test says otherwise.
    mockEmitWithAck.mockResolvedValue(undefined);
  });

  it("is in the loading state until a resolved play state arrives", () => {
    withResolved(undefined);
    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
    expect(result.current.playState.state).toBe("loading");
    // No data and no error yet: this is the brief initial load, not the
    // "waiting for the game to start" state.
    expect(result.current.waitingToStart).toBe(false);
  });

  it("reports waitingToStart when the play state 404s (game not started)", () => {
    withResolvedError(404);
    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
    expect(result.current.schedule).toBeNull();
    expect(result.current.waitingToStart).toBe(true);
  });

  it("does not treat a non-404 play-state error as waiting-to-start", () => {
    withResolvedError(500);
    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
    expect(result.current.waitingToStart).toBe(false);
  });

  it("reads the play state again when the game's setup changes (e.g. it started)", async () => {
    withResolvedError(404);
    renderHook(() => usePlayFlow("g1", "A1NS"));
    expect(mockUseSWR).toHaveBeenCalledWith(
      "/api/games/g1/play-state/A1NS",
      expect.any(Function),
      expect.anything(),
    );
    notify({ topics: ["game"] });
    await waitPastWindow();
    expect(mockRefreshResolved).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["the seating", ["participants"]],
    ["a clash at a table", ["entries"]],
    ["a result", ["results"]],
  ])("reads the play state again for %s in its section", async (_, topics) => {
    withEnteringRound([round(1, [1, 2])]);
    renderHook(() => usePlayFlow("g1", "A1NS"));
    notify({ topics, sections: ["A"] });
    await waitPastWindow();
    expect(mockRefreshResolved).toHaveBeenCalledTimes(1);
  });

  it("starts on the round the server resolved as current", () => {
    withResolved({
      assignmentId: "A1",
      side: "NS",
      rounds: [round(1, [1, 2], { confirmed: true }), round(2, [3, 4])],
      phase: enteringPhase(1, 3),
    });

    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
    expect(result.current.playState).toEqual({
      state: "roundInfo",
      roundIndex: 1,
    });
  });

  it("reports gameComplete when the server resolves the event complete", () => {
    withResolved({
      assignmentId: "A1",
      side: "NS",
      rounds: [round(1, [1], { confirmed: true })],
      phase: { kind: "complete" },
    });

    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
    expect(result.current.playState.state).toBe("gameComplete");
  });

  it("shows the between-rounds wait when the server resolves awaitingNextRound", () => {
    withResolved({
      assignmentId: "A1",
      side: "NS",
      rounds: [round(1, [1], { confirmed: true })],
      phase: { kind: "awaitingNextRound", completedRound: 1 },
    });

    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
    expect(result.current.playState).toEqual({
      state: "awaitingNextRound",
      completedRound: 1,
    });
  });

  it("resumes directly on waiting when the server resolved a pending submission", () => {
    const position: WithinRoundPosition = {
      at: "waitingConfirmation",
      boardNumber: 2,
      result: "4SN=",
    };
    withResolved({
      assignmentId: "A1",
      side: "NS",
      rounds: [round(1, [1, 2])],
      phase: { kind: "round", roundIndex: 0, position },
    });

    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
    // The entered result comes back too, so the waiting screen can show it
    // after the player returns to the screen.
    expect(result.current.playState).toEqual({
      state: "waiting",
      roundIndex: 0,
      boardIndex: 1,
      result: "4SN=",
    });
  });

  it("resumes directly on a mismatch when the server resolved one", () => {
    const position: WithinRoundPosition = {
      at: "mismatch",
      boardNumber: 1,
      nsBoardNumber: 1,
      nsResult: "3NTN=",
      ewBoardNumber: 1,
      ewResult: "3NTN+1",
    };
    withResolved({
      assignmentId: "A1",
      side: "NS",
      rounds: [round(1, [1])],
      phase: { kind: "round", roundIndex: 0, position },
    });

    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
    expect(result.current.playState).toEqual({
      state: "mismatch",
      roundIndex: 0,
      boardIndex: 0,
      nsBoardNumber: 1,
      nsResult: "3NTN=",
      ewBoardNumber: 1,
      ewResult: "3NTN+1",
    });
  });

  it("does not read again for another section's results or clashes", async () => {
    withEnteringRound([round(1, [1, 2])]);
    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
    act(() => result.current.handleEnterRound());
    act(() => result.current.submitResult(1, "3NTN="));
    notify({ topics: ["results"], sections: ["B"] });
    notify({ topics: ["entries"], sections: ["B"] });
    notify({ topics: ["results"], gameId: "other-game" });
    await waitPastWindow();
    expect(mockRefreshResolved).not.toHaveBeenCalled();
    expect(result.current.playState.state).toBe("waiting");
  });
  it("a malformed seat follows only notifications that name no section", async () => {
    withEnteringRound([round(1, [1, 2])]);
    renderHook(() => usePlayFlow("g1", "not-a-seat"));
    notify({ topics: ["results"], sections: ["A"] });
    await waitPastWindow();
    expect(mockRefreshResolved).not.toHaveBeenCalled();
    notify({ topics: ["results"] });
    await waitPastWindow();
    expect(mockRefreshResolved).toHaveBeenCalledTimes(1);
  });

  it("enters a round then submits a result, emitting SUBMIT_RESULT", () => {
    withEnteringRound([round(1, [1, 2])]);

    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

    act(() => result.current.handleEnterRound());
    expect(result.current.playState).toEqual({
      state: "enterContract",
      roundIndex: 0,
      boardIndex: 0,
    });

    act(() => result.current.submitResult(1, "3NTN="));

    // Transitions to waiting and emits the submission for board 1, carrying
    // the seat's player token read from the token store.
    expect(result.current.playState.state).toBe("waiting");
    expect(mockGetPlayerToken).toHaveBeenCalledWith("g1");
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      SocketEvents.SUBMIT_RESULT,
      expect.objectContaining({
        gameId: "g1",
        seat: "A1NS",
        token: "tok-1",
        roundNumber: 1,
        boardNumber: 1,
        result: "3NTN=",
      }),
      10_000,
    );
  });

  describe("when the server answers a submission", () => {
    /** Submit board 1, with the server's answer left for the test to give. */
    function submitAwaitingAnswer() {
      let answer!: { resolve: () => void; reject: (e: Error) => void };
      mockEmitWithAck.mockImplementation(
        () =>
          new Promise<void>((resolve, reject) => {
            answer = { resolve, reject };
          }),
      );
      withEnteringRound([round(1, [1, 2])]);
      const hook = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => hook.result.current.handleEnterRound());
      act(() => hook.result.current.submitResult(1, "3NTN="));
      return { ...hook, answer };
    }

    /** The server now places the seat on board 2 (e.g. a ruling on board 1). */
    const movedOn = {
      assignmentId: "A1",
      side: "NS",
      rounds: [round(1, [1, 2])],
      phase: enteringPhase(0, 2),
    };

    it("keeps waiting when the submission is accepted", async () => {
      const { result, answer } = submitAwaitingAnswer();
      await act(async () => answer.resolve());
      expect(mockRefreshResolved).not.toHaveBeenCalled();
      expect(result.current.playState.state).toBe("waiting");
    });

    it("re-reads its position when the submission is refused", async () => {
      mockRefreshResolved.mockResolvedValueOnce(movedOn);
      const { result, answer } = submitAwaitingAnswer();
      await act(async () => answer.reject(new Error("already has a result")));
      expect(mockRefreshResolved).toHaveBeenCalled();
      expect(result.current.playState).toEqual(
        playStateFromResolved(movedOn as never),
      );
    });

    it("re-reads its position when the server never answers", async () => {
      mockRefreshResolved.mockResolvedValueOnce(movedOn);
      const { result, answer } = submitAwaitingAnswer();
      // emitWithAck gives up after the submit timeout.
      await act(async () =>
        answer.reject(new Error("Timeout waiting for game:submitResult")),
      );
      expect(result.current.playState).toEqual(
        playStateFromResolved(movedOn as never),
      );
    });

    it("stays put when the re-read returns nothing", async () => {
      mockRefreshResolved.mockResolvedValueOnce(undefined);
      const { result, answer } = submitAwaitingAnswer();
      await act(async () => answer.reject(new Error("offline")));
      expect(result.current.playState.state).toBe("waiting");
    });

    it("reads its position again on reconnect, and moves on if the board was settled meanwhile", async () => {
      const { result, rerender } = submitAwaitingAnswer();
      mockEmitWithAck.mockResolvedValue(undefined);
      mockRefreshResolved.mockClear();
      const onConnect = socketOn.mock.calls.filter(
        (c) => c[0] === SocketEvents.CONNECT,
      );
      await act(async () => {
        for (const [, handler] of onConnect) await handler();
      });
      // It rejoins the game's room, then reads again.
      expect(mockEmitWithAck).toHaveBeenCalledWith(SocketEvents.JOIN_GAME, {
        gameId: "g1",
      });
      expect(mockRefreshResolved).toHaveBeenCalled();
      // The confirmation it missed is in the answer.
      serverSettles(rerender, [1]);
      expect(result.current.playState).toEqual({
        state: "boardResults",
        roundIndex: 0,
        boardIndex: 0,
      });
    });

    it("keeps a seat that is entering a round where it is after a reconnect read", async () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      withEnteringRound([round(1, [1, 2])]);
      act(() => rerender());
      expect(result.current.playState).toEqual({
        state: "enterContract",
        roundIndex: 0,
        boardIndex: 0,
      });
    });
  });

  it("includes the opening lead when one is given", () => {
    withEnteringRound([round(1, [1, 2])]);
    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
    act(() => result.current.handleEnterRound());
    act(() => result.current.submitResult(1, "3NTN=", "SA"));
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      SocketEvents.SUBMIT_RESULT,
      expect.objectContaining({ lead: "SA" }),
      10_000,
    );
    expect(result.current.playState).toMatchObject({
      state: "waiting",
      lead: "SA",
    });
  });
  it("emits an empty token when no player token is stored", () => {
    mockGetPlayerToken.mockReturnValue(null);
    withEnteringRound([round(1, [1, 2])]);

    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

    act(() => result.current.handleEnterRound());
    act(() => result.current.submitResult(1, "3NTN="));

    expect(mockEmitWithAck).toHaveBeenCalledWith(
      SocketEvents.SUBMIT_RESULT,
      expect.objectContaining({ token: "" }),
      10_000,
    );
  });

  it("submits the board chosen in the wizard, not the positional first board", () => {
    withEnteringRound([round(1, [1, 2])]);

    const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

    act(() => result.current.handleEnterRound());
    // Player picks the second board of the round in the wizard.
    act(() => result.current.submitResult(2, "4SE="));

    // waiting state tracks board 2 (index 1) and the entered result (shown on
    // the waiting screen), and the emit carries board 2.
    expect(result.current.playState).toEqual({
      state: "waiting",
      roundIndex: 0,
      boardIndex: 1,
      result: "4SE=",
    });
    expect(mockEmitWithAck).toHaveBeenCalledWith(
      SocketEvents.SUBMIT_RESULT,
      expect.objectContaining({ boardNumber: 2, result: "4SE=" }),
      10_000,
    );
  });

  it("listens for game:changed and stops on unmount", () => {
    withEnteringRound([round(1, [1])]);
    const { unmount } = renderHook(() => usePlayFlow("g1", "A1NS"));
    const listening = socketOn.mock.calls
      .filter((c) => c[0] === SocketEvents.GAME_CHANGED)
      .map((c) => c[1]);
    // One for the play-state read, one for schedule changes.
    expect(listening).toHaveLength(2);
    unmount();
    for (const handler of listening) {
      expect(socketOff).toHaveBeenCalledWith(
        SocketEvents.GAME_CHANGED,
        handler,
      );
    }
  });

  describe("when a fresh read says the board it is waiting on is settled", () => {
    it.each([
      ["both pairs agreed", "CONFIRMED"],
      ["the director overrode it", "OVERRIDDEN"],
      ["the director cancelled it", "CANCELLED"],
      ["the director removed the teams board", "REMOVED_TEAMS"],
    ])("shows the board's results when %s", (_, status) => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      expect(result.current.playState.state).toBe("waiting");
      serverSettles(rerender, [1], status);
      expect(result.current.playState).toEqual({
        state: "boardResults",
        roundIndex: 0,
        boardIndex: 0,
      });
    });

    it("moves on from a clash when the board is then settled", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      serverSeesClash(rerender, {
        boardNumber: 1,
        nsBoardNumber: 1,
        nsResult: "3NTN=",
        ewBoardNumber: 1,
        ewResult: "3NTN+1",
      });
      expect(result.current.playState.state).toBe("mismatch");
      serverSettles(rerender, [1], "OVERRIDDEN");
      expect(result.current.playState.state).toBe("boardResults");
    });

    it("leaves a seat that is not waiting on it alone", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      expect(result.current.playState.state).toBe("roundInfo");
      serverSettles(rerender, [1]);
      expect(result.current.playState.state).toBe("roundInfo");
    });

    it("keeps waiting when another board is settled", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      serverSettles(rerender, [2]);
      expect(result.current.playState.state).toBe("waiting");
    });
  });

  describe("when a fresh read says both pairs' entries disagree", () => {
    it("shows the clash to a seat waiting on that board", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      serverSeesClash(rerender, {
        boardNumber: 1,
        nsBoardNumber: 1,
        nsResult: "3NTN=",
        ewBoardNumber: 1,
        ewResult: "3NTN+1",
      });
      expect(result.current.playState).toEqual({
        state: "mismatch",
        roundIndex: 0,
        boardIndex: 0,
        nsBoardNumber: 1,
        nsResult: "3NTN=",
        ewBoardNumber: 1,
        ewResult: "3NTN+1",
      });
    });

    it("leaves a seat that has not entered its result alone", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      serverSeesClash(rerender, {
        boardNumber: 1,
        nsBoardNumber: 1,
        nsResult: "x",
        ewBoardNumber: 1,
        ewResult: "y",
      });
      expect(result.current.playState.state).toBe("roundInfo");
    });
  });

  describe("an answer older than what the seat has seen", () => {
    it("never moves a waiting seat back to entering its result", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      // A read that started before the entry was stored lands afterwards.
      withEnteringRound([round(1, [1, 2])]);
      act(() => rerender());
      expect(result.current.playState).toMatchObject({
        state: "waiting",
        boardIndex: 0,
      });
    });

    it("never moves a seat on its board's results back to a clash or to waiting", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      serverSettles(rerender, [1]);
      expect(result.current.playState.state).toBe("boardResults");
      // The clash read, overtaken by the confirmation, lands last.
      serverSeesClash(rerender, {
        boardNumber: 1,
        nsBoardNumber: 1,
        nsResult: "3NTN=",
        ewBoardNumber: 1,
        ewResult: "4SN=",
      });
      expect(result.current.playState.state).toBe("boardResults");
    });
  });

  describe("handleReenter", () => {
    it("moves from mismatch back to enterContract", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      serverSeesClash(rerender, {
        boardNumber: 1,
        nsBoardNumber: 1,
        nsResult: "a",
        ewBoardNumber: 1,
        ewResult: "b",
      });
      expect(result.current.playState.state).toBe("mismatch");

      act(() => result.current.handleReenter());
      expect(result.current.playState).toEqual({
        state: "enterContract",
        roundIndex: 0,
        boardIndex: 0,
      });
    });

    it("is a no-op outside the mismatch state", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleReenter());
      expect(result.current.playState.state).toBe("roundInfo");
    });
  });

  describe("withdrawSubmission", () => {
    it("clears the entry server-side then returns to enterContract", async () => {
      mockEmitWithAck.mockResolvedValue({});
      withEnteringRound([round(1, [1, 2])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(2, "3NTN="));
      expect(result.current.playState.state).toBe("waiting");

      await act(async () => {
        await result.current.withdrawSubmission();
      });

      expect(mockEmitWithAck).toHaveBeenCalledWith(
        SocketEvents.WITHDRAW_SUBMISSION,
        {
          gameId: "g1",
          seat: "A1NS",
          token: "tok-1",
          roundNumber: 1,
          tableNumber: 1,
          boardNumber: 2,
        },
      );
      expect(result.current.playState).toEqual({
        state: "enterContract",
        roundIndex: 0,
        boardIndex: 1,
      });
    });

    it("stays on waiting and rejects when the server refuses", async () => {
      mockEmitWithAck.mockRejectedValue(new Error("already confirmed"));
      withEnteringRound([round(1, [1, 2])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));

      await act(async () => {
        await expect(result.current.withdrawSubmission()).rejects.toThrow(
          "already confirmed",
        );
      });
      expect(result.current.playState.state).toBe("waiting");
    });

    it("sends an empty token when no player token is stored", async () => {
      mockEmitWithAck.mockResolvedValue({});
      withEnteringRound([round(1, [1, 2])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      mockGetPlayerToken.mockReturnValue(null);
      await act(async () => {
        await result.current.withdrawSubmission();
      });
      expect(mockEmitWithAck).toHaveBeenCalledWith(
        SocketEvents.WITHDRAW_SUBMISSION,
        expect.objectContaining({ token: "" }),
      );
    });
    it("is a no-op when the schedule has since been lost", async () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      mockEmitWithAck.mockClear(); // the submit's own call
      withResolved({
        assignmentId: "A1",
        side: "NS",
        phase: { kind: "complete" },
      });
      rerender();
      await act(async () => {
        await result.current.withdrawSubmission();
      });
      expect(mockEmitWithAck).not.toHaveBeenCalled();
      expect(result.current.playState.state).toBe("waiting");
    });
    it("is a no-op when the waiting round is no longer in the schedule", async () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      mockEmitWithAck.mockClear(); // the submit's own call
      withResolved({
        assignmentId: "A1",
        side: "NS",
        rounds: [],
        phase: { kind: "complete" },
      });
      rerender();
      await act(async () => {
        await result.current.withdrawSubmission();
      });
      expect(mockEmitWithAck).not.toHaveBeenCalled();
      expect(result.current.playState.state).toBe("waiting");
    });
    it("is a no-op outside the waiting state", async () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      await act(async () => {
        await result.current.withdrawSubmission();
      });
      expect(mockEmitWithAck).not.toHaveBeenCalled();
      expect(result.current.playState.state).toBe("roundInfo");
    });
  });

  // Drive a single board of round 0 all the way to boardResults.
  function toBoardResults(
    view: {
      result: { current: ReturnType<typeof usePlayFlow> };
      rerender: () => void;
    },
    boardNumber: number,
  ) {
    act(() => view.result.current.handleEnterRound());
    act(() => view.result.current.submitResult(boardNumber, "3NTN="));
    serverSettles(view.rerender, [boardNumber]);
  }

  describe("handleBoardResultsNext", () => {
    it("advances to the next board in the same round", () => {
      withEnteringRound([round(1, [1, 2])]);
      const view = renderHook(() => usePlayFlow("g1", "A1NS"));
      const { result } = view;

      toBoardResults(view, 1);
      expect(result.current.playState.state).toBe("boardResults");

      act(() => result.current.handleBoardResultsNext());
      expect(result.current.playState).toEqual({
        state: "enterContract",
        roundIndex: 0,
        boardIndex: 1,
      });
    });

    it("offers the deal-entry step when the round completes and hand entry is on", () => {
      withEnteringRound([round(1, [1]), round(2, [2])]);
      const view = renderHook(() => usePlayFlow("g1", "A1NS", true));
      const { result } = view;

      toBoardResults(view, 1);
      // With hand entry on, finishing a round's last board offers the optional
      // deal-entry step before advancing.
      act(() => result.current.handleBoardResultsNext());
      expect(result.current.playState).toEqual({
        state: "enterDeals",
        roundIndex: 0,
        nextRoundIndex: 1,
      });
      act(() => result.current.handleDealsContinue());
      expect(result.current.playState).toEqual({
        state: "moveInfo",
        nextRoundIndex: 1,
      });
    });

    it("skips the deal-entry step and shows move info when hand entry is off", () => {
      withEnteringRound([round(1, [1]), round(2, [2])]);
      const view = renderHook(() => usePlayFlow("g1", "A1NS"));
      const { result } = view;

      toBoardResults(view, 1);
      act(() => result.current.handleBoardResultsNext());
      expect(result.current.playState).toEqual({
        state: "moveInfo",
        nextRoundIndex: 1,
      });
    });

    it("completes the game after the last board of the last round with hand entry on", () => {
      withEnteringRound([round(1, [1])]);
      const view = renderHook(() => usePlayFlow("g1", "A1NS", true));
      const { result } = view;

      toBoardResults(view, 1);
      act(() => result.current.handleBoardResultsNext());
      expect(result.current.playState.state).toBe("enterDeals");
      act(() => result.current.handleDealsContinue());
      expect(result.current.playState.state).toBe("gameComplete");
    });

    it("completes the game after the last board of the last round with hand entry off", () => {
      withEnteringRound([round(1, [1])]);
      const view = renderHook(() => usePlayFlow("g1", "A1NS"));
      const { result } = view;

      toBoardResults(view, 1);
      act(() => result.current.handleBoardResultsNext());
      expect(result.current.playState.state).toBe("gameComplete");
    });

    it("is a no-op outside the boardResults state", () => {
      withEnteringRound([round(1, [1])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleBoardResultsNext());
      expect(result.current.playState.state).toBe("roundInfo");
    });

    it("no-ops when the schedule ref is null", () => {
      withResolved({
        assignmentId: "A1",
        side: "NS",
        phase: { kind: "complete" },
      });
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleBoardResultsNext());
      expect(result.current.playState.state).toBe("gameComplete");
    });
  });

  describe("handleMoveInfoContinue", () => {
    it("moves from moveInfo to the next roundInfo", () => {
      withEnteringRound([round(1, [1]), round(2, [2])]);
      const view = renderHook(() => usePlayFlow("g1", "A1NS", true));
      const { result } = view;

      toBoardResults(view, 1);
      act(() => result.current.handleBoardResultsNext());
      expect(result.current.playState.state).toBe("enterDeals");
      act(() => result.current.handleDealsContinue());
      expect(result.current.playState.state).toBe("moveInfo");

      act(() => result.current.handleMoveInfoContinue());
      expect(result.current.playState).toEqual({
        state: "roundInfo",
        roundIndex: 1,
      });
    });

    it("is a no-op outside the moveInfo state", () => {
      withEnteringRound([round(1, [1])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleMoveInfoContinue());
      expect(result.current.playState.state).toBe("roundInfo");
    });
  });

  describe("handleSitOutContinue", () => {
    it("moves to move info when more rounds remain", () => {
      // The server resolves the current round as a sit-out the player is
      // resting on; Continue advances past it.
      withResolved({
        assignmentId: "A1",
        side: "NS",
        rounds: [round(1, [], { sitOut: true }), round(2, [2])],
        phase: { kind: "sitOut", roundIndex: 0 },
      });
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      expect(result.current.playState).toEqual({
        state: "roundInfo",
        roundIndex: 0,
      });
      act(() => result.current.handleSitOutContinue());
      expect(result.current.playState).toEqual({
        state: "moveInfo",
        nextRoundIndex: 1,
      });
    });

    it("completes the game when on the last round", () => {
      withResolved({
        assignmentId: "A1",
        side: "NS",
        rounds: [round(1, [], { sitOut: true })],
        phase: { kind: "sitOut", roundIndex: 0 },
      });
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleSitOutContinue());
      expect(result.current.playState.state).toBe("gameComplete");
    });

    it("is a no-op outside the roundInfo state", () => {
      withEnteringRound([round(1, [1])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      // Enter the round so we're in enterContract, not roundInfo.
      act(() => result.current.handleEnterRound());
      act(() => result.current.handleSitOutContinue());
      expect(result.current.playState.state).toBe("enterContract");
    });

    it("no-ops when the schedule ref is null", () => {
      withResolved({
        assignmentId: "A1",
        side: "NS",
        phase: { kind: "complete" },
      });
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleSitOutContinue());
      expect(result.current.playState.state).toBe("gameComplete");
    });
  });

  describe("submitResult guards", () => {
    it("is a no-op when not in enterContract", () => {
      withEnteringRound([round(1, [1])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      // Still in roundInfo.
      act(() => result.current.submitResult(1, "3NTN="));
      expect(result.current.playState.state).toBe("roundInfo");
      expect(socketEmit).not.toHaveBeenCalled();
    });

    it("is a no-op when the board is not part of the round", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleEnterRound());
      // Board 99 is not in the round.
      act(() => result.current.submitResult(99, "3NTN="));
      expect(result.current.playState.state).toBe("enterContract");
      expect(socketEmit).not.toHaveBeenCalled();
    });

    it("no-ops when the schedule ref is null", () => {
      withResolved({
        assignmentId: "A1",
        side: "NS",
        phase: { kind: "complete" },
      });
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.submitResult(1, "3NTN="));
      expect(socketEmit).not.toHaveBeenCalled();
    });
  });

  describe("resolved sit-out handling", () => {
    it("rests on a sit-out round the server resolved as current", () => {
      withResolved({
        assignmentId: "A1",
        side: "NS",
        rounds: [round(1, [], { sitOut: true }), round(2, [3, 4])],
        phase: { kind: "sitOut", roundIndex: 0 },
      });
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      // The router renders the sit-out page off round.sitOut; the flow sits on
      // the round entry for that index.
      expect(result.current.playState).toEqual({
        state: "roundInfo",
        roundIndex: 0,
      });
    });
  });

  describe("handleEnterRound guard", () => {
    it("is a no-op outside the roundInfo state", () => {
      withEnteringRound([round(1, [1])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      // First enter moves roundInfo -> enterContract.
      act(() => result.current.handleEnterRound());
      expect(result.current.playState.state).toBe("enterContract");

      // Second enter, now not in roundInfo, is ignored.
      act(() => result.current.handleEnterRound());
      expect(result.current.playState.state).toBe("enterContract");
    });
  });

  describe("re-initialisation guard on background revalidation", () => {
    it("does not reset play state when a fresh resolved object arrives for the same key", () => {
      const resolved = {
        assignmentId: "A1",
        side: "NS",
        rounds: [round(1, [1, 2])],
        phase: enteringPhase(0, 1),
      };
      withResolved(resolved);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleEnterRound());
      expect(result.current.playState.state).toBe("enterContract");

      // A background revalidation returns a new (but equivalent) object.
      withResolved({ ...resolved, rounds: [round(1, [1, 2])] });
      rerender();

      // State is preserved, not reset to roundInfo.
      expect(result.current.playState.state).toBe("enterContract");
    });

    it("does not fall back to loading when a revalidation transiently drops the data", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleEnterRound());
      expect(result.current.playState.state).toBe("enterContract");

      // SWR transiently returns no data (still the same key).
      withResolved(undefined);
      rerender();

      // Already initialised for this key, so we keep the current state
      // rather than resetting to loading.
      expect(result.current.playState.state).toBe("enterContract");
    });
  });

  describe("schedule change resync (design §11)", () => {
    const resolved = {
      assignmentId: "A1",
      side: "NS",
      rounds: [round(1, [1, 2])],
      phase: enteringPhase(0, 1),
    };
    const complete = {
      ...resolved,
      rounds: [round(1, [1, 2], { confirmed: true })],
      phase: { kind: "complete" },
    };
    it("re-reads the play state and replaces the position with the server's", async () => {
      withResolved(resolved);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      expect(result.current.playState.state).toBe("enterContract");
      // The read says the event is now complete: unlike an ordinary read,
      // the position is replaced rather than kept.
      mockRefreshResolved.mockResolvedValueOnce(complete);
      await act(async () => notify({ topics: ["schedule"] }));
      expect(mockRefreshResolved).toHaveBeenCalledTimes(1);
      expect(result.current.playState.state).toBe("gameComplete");
    });
    it("answers a schedule change for its own section, and not another's", async () => {
      withResolved(resolved);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      mockRefreshResolved.mockResolvedValue(complete);
      await act(async () => notify({ topics: ["schedule"], sections: ["B"] }));
      expect(mockRefreshResolved).not.toHaveBeenCalled();
      expect(result.current.playState.state).toBe("enterContract");
      await act(async () => notify({ topics: ["schedule"], sections: ["A"] }));
      expect(result.current.playState.state).toBe("gameComplete");
    });
  });
  describe("auto-advance from the between-rounds wait (Stage 4)", () => {
    it("advances a waiting player when a fresh resolved draws the next round", () => {
      withResolved({
        assignmentId: "A1",
        side: "NS",
        rounds: [round(1, [1], { confirmed: true })],
        phase: { kind: "awaitingNextRound", completedRound: 1 },
      });
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));

      expect(result.current.playState).toEqual({
        state: "awaitingNextRound",
        completedRound: 1,
      });

      // The director draws round 2: a fresh resolved arrives (same key) with a
      // playable round now current.
      withResolved({
        assignmentId: "A1",
        side: "NS",
        rounds: [round(1, [1], { confirmed: true }), round(2, [2])],
        phase: enteringPhase(1, 2),
      });
      rerender();

      expect(result.current.playState).toEqual({
        state: "roundInfo",
        roundIndex: 1,
      });
    });

    it("does not clobber an active round when a fresh resolved arrives", () => {
      withEnteringRound([round(1, [1, 2])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      expect(result.current.playState.state).toBe("waiting");

      // A background revalidation hands back a resolved object that would, if
      // applied, move the player — but they are mid-round, so it must be
      // ignored.
      withResolved({
        assignmentId: "A1",
        side: "NS",
        rounds: [round(1, [1, 2]), round(2, [3])],
        phase: enteringPhase(1, 3),
      });
      rerender();

      // Still waiting on their own board; local progress preserved.
      expect(result.current.playState).toEqual({
        state: "waiting",
        roundIndex: 0,
        boardIndex: 0,
        result: "3NTN=",
      });
    });
  });

  // Reaching the defensive `!round` guards requires the schedule to shrink out
  // from under a play state that already references a now-missing round index.
  // A 0-round resolved object stays non-null (rounds is a truthy empty array),
  // so the ref updates but the play state is preserved by the init guard.
  describe("defensive missing-round guards after the schedule shrinks", () => {
    function emptyRoundsResolved() {
      return {
        assignmentId: "A1",
        side: "NS",
        rounds: [] as unknown[],
        phase: { kind: "complete" as const },
      };
    }

    it("a read whose round has vanished leaves a waiting seat waiting", () => {
      withEnteringRound([round(1, [1])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));
      act(() => result.current.handleEnterRound());
      act(() => result.current.submitResult(1, "3NTN="));
      expect(result.current.playState.state).toBe("waiting");
      withResolved(emptyRoundsResolved());
      act(() => rerender());
      expect(result.current.playState.state).toBe("waiting");
    });

    it("submitResult no-ops when the referenced round has vanished", () => {
      withEnteringRound([round(1, [1])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));

      act(() => result.current.handleEnterRound());
      expect(result.current.playState.state).toBe("enterContract");

      withResolved(emptyRoundsResolved());
      rerender();

      act(() => result.current.submitResult(1, "3NTN="));
      // Still enterContract; no emit, since the round is gone.
      expect(result.current.playState.state).toBe("enterContract");
      expect(socketEmit).not.toHaveBeenCalled();
    });

    it("handleBoardResultsNext no-ops when the referenced round has vanished", () => {
      withEnteringRound([round(1, [1])]);
      const { result, rerender } = renderHook(() => usePlayFlow("g1", "A1NS"));

      toBoardResults({ result, rerender }, 1);
      expect(result.current.playState.state).toBe("boardResults");

      withResolved(emptyRoundsResolved());
      rerender();

      act(() => result.current.handleBoardResultsNext());
      expect(result.current.playState.state).toBe("boardResults");
    });
  });

  describe("play-state SWR retry policy", () => {
    // The hook configures SWR to retry on error EXCEPT on a 404 (the expected
    // "seated, waiting for the game to start" state). We drive the option
    // predicate directly since SWR itself is mocked.
    function shouldRetryOnError() {
      withResolvedError(404);
      renderHook(() => usePlayFlow("g1", "A1NS"));
      const opts = mockUseSWR.mock.calls.at(-1)?.[2] as {
        shouldRetryOnError: (e: Error & { status?: number }) => boolean;
      };
      return opts.shouldRetryOnError;
    }

    it("does not retry on a 404", () => {
      const predicate = shouldRetryOnError();
      const err = Object.assign(new Error("not found"), { status: 404 });
      expect(predicate(err)).toBe(false);
    });

    it("retries on any other error status", () => {
      const predicate = shouldRetryOnError();
      const err = Object.assign(new Error("server error"), { status: 500 });
      expect(predicate(err)).toBe(true);
    });
  });

  describe("submitDeal", () => {
    it("emits DEAL_SUBMIT with the seat token and resolves the ack", async () => {
      mockEmitWithAck.mockResolvedValue({ stored: true });
      withEnteringRound([round(1, [1])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      const deal = { N: "SAKQ", E: "", S: "", W: "" } as unknown as never;
      let ack: { stored: boolean } | undefined;
      await act(async () => {
        ack = await result.current.submitDeal(1, deal);
      });

      expect(ack).toEqual({ stored: true });
      expect(mockEmitWithAck).toHaveBeenCalledWith(
        SocketEvents.DEAL_SUBMIT,
        expect.objectContaining({
          gameId: "g1",
          seat: "A1NS",
          token: "tok-1",
          boardNumber: 1,
          deal,
        }),
      );
    });

    it("sends an empty token when none is stored", async () => {
      mockGetPlayerToken.mockReturnValue(null);
      mockEmitWithAck.mockResolvedValue({ stored: false });
      withEnteringRound([round(1, [1])]);
      const { result } = renderHook(() => usePlayFlow("g1", "A1NS"));

      await act(async () => {
        await result.current.submitDeal(2, {} as unknown as never);
      });

      expect(mockEmitWithAck).toHaveBeenCalledWith(
        SocketEvents.DEAL_SUBMIT,
        expect.objectContaining({ token: "", boardNumber: 2 }),
      );
    });
  });
});
