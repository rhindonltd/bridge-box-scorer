import { describe, it, expect, vi, beforeEach } from "vitest";
// The game is open: the finalised guard (tested on its own) lets events through.
vi.mock("@/db/game-index/queries/is-game-finalised", () => ({
  isGameFinalised: vi.fn().mockResolvedValue(false),
}));
import { SocketEvents } from "@/socket/socket-events";

const mockDb = {};

vi.mock("@/db/games", () => ({
  getDb: vi.fn(async () => mockDb),
}));

// The handler reads the target board's status and ruling; default to a board
// still waiting for the players. Individual tests override it.
vi.mock("@/db/games/queries/get-board-state", () => ({
  getBoardState: vi.fn(async () => ({
    status: "NOT_PLAYED",
    directorOverrideResult: null,
  })),
}));

// The side comes from where the pair sits on the board row; default to the
// seat's own direction, as for most movements.
vi.mock("@/db/games/queries/seat-side", () => ({
  seatSideAtBoard: vi.fn(async (_db: unknown, seat: string) => seat.slice(-2)),
}));
vi.mock("@/db/games/actions/set-board-result", () => ({
  confirmBoardResult: vi.fn(async () => true),
}));
vi.mock("@/socket/handlers/results/broadcast-results", () => ({
  broadcastResultsChanged: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/db/games/actions/create-submission", () => ({
  createBoardSubmission: vi.fn(),
}));

vi.mock("@/db/games/queries/find-submissions", () => ({
  findBoardSubmissions: vi.fn(),
}));

vi.mock("@/db/games/actions/delete-submissions", () => ({
  deleteBoardSubmissions: vi.fn(),
}));

vi.mock("@/socket/middleware/participant-auth", () => ({
  assertPlayer: vi.fn(),
}));

// The wrapper mints a per-event child logger; capture a shared mock (via
// vi.hoisted so it exists before the hoisted vi.mock factory runs) so the
// downstream-failure test can assert the error was logged.
const mockLog = vi.hoisted(() => ({
  error: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
}));
vi.mock("@/lib/log", () => ({
  logger: mockLog,
  childLogger: () => mockLog,
}));

import { createBoardSubmission } from "@/db/games/actions/create-submission";
import { findBoardSubmissions } from "@/db/games/queries/find-submissions";
import { getBoardState } from "@/db/games/queries/get-board-state";
import { confirmBoardResult } from "@/db/games/actions/set-board-result";
import { getDb } from "@/db/games";
import { deleteBoardSubmissions } from "@/db/games/actions/delete-submissions";
import { broadcastResultsChanged } from "@/socket/handlers/results/broadcast-results";
import { assertPlayer } from "@/socket/middleware/participant-auth";
import { seatSideAtBoard } from "@/db/games/queries/seat-side";
import { registerSubmitResultHandler } from "./submit-result.handler";

function makeSocket() {
  return { data: {}, id: "test", on: vi.fn() } as any;
}

function makeIo() {
  const emit = vi.fn();
  return { to: vi.fn(() => ({ emit })), _emit: emit } as any;
}

function submission(
  side: "NS" | "EW",
  boardNumber: number,
  result: string,
): any {
  return { side, boardNumber, result };
}

describe("registerSubmitResultHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: token is valid. assertPlayer resolves true and does not touch cb.
    vi.mocked(assertPlayer).mockResolvedValue(true);
    vi.mocked(createBoardSubmission).mockResolvedValue(undefined as any);
    vi.mocked(deleteBoardSubmissions).mockResolvedValue(undefined as any);
    // Default: only one side has submitted, so no confirm/mismatch yet.
    vi.mocked(findBoardSubmissions).mockResolvedValue([
      submission("NS", 1, "3NTN="),
    ] as any);
  });

  it("registers handler on SUBMIT_RESULT event", () => {
    const socket = makeSocket();
    registerSubmitResultHandler(socket, makeIo());
    expect(socket.on).toHaveBeenCalledWith(
      SocketEvents.SUBMIT_RESULT,
      expect.any(Function),
    );
  });

  it("rejects a submission against a SIT_OUT board", async () => {
    vi.mocked(getBoardState).mockResolvedValueOnce({
      status: "SIT_OUT",
      directorOverrideResult: null,
    });

    const socket = makeSocket();
    const io = makeIo();
    registerSubmitResultHandler(socket, io);

    const handler = socket.on.mock.calls[0][1];
    const cb = vi.fn();

    await handler(
      {
        gameId: "g1",
        seat: "A1NS",
        token: "tok",
        roundNumber: 2,
        tableNumber: 3,
        boardNumber: 3,
        result: "3NTN=",
      },
      cb,
    );

    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: "This board is a sit-out",
    });
    expect(createBoardSubmission).not.toHaveBeenCalled();
  });

  const payload = {
    gameId: "g1",
    seat: "A1NS",
    token: "tok",
    roundNumber: 1,
    tableNumber: 1,
    boardNumber: 1,
    result: "3NTN=",
  };

  async function submit(over: Record<string, unknown> = {}) {
    const socket = makeSocket();
    const io = makeIo();
    registerSubmitResultHandler(socket, io);
    const cb = vi.fn();
    await socket.on.mock.calls[0][1]({ ...payload, ...over }, cb);
    return { cb, io };
  }

  it("refuses when the game no longer exists", async () => {
    vi.mocked(getDb).mockResolvedValueOnce(null as never);
    const { cb } = await submit();
    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: "Game not found",
    });
    expect(createBoardSubmission).not.toHaveBeenCalled();
  });

  it("refuses a board that is not in play at that table", async () => {
    vi.mocked(getBoardState).mockResolvedValueOnce(null);
    const { cb } = await submit({ boardNumber: 99 });
    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: "This board is not on your schedule",
    });
    expect(seatSideAtBoard).not.toHaveBeenCalled();
    expect(createBoardSubmission).not.toHaveBeenCalled();
  });

  it("refuses a board the pair does not play", async () => {
    vi.mocked(seatSideAtBoard).mockResolvedValueOnce(null);
    const { cb } = await submit({ tableNumber: 4 });
    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: "This board is not on your schedule",
    });
    expect(createBoardSubmission).not.toHaveBeenCalled();
  });

  it.each([
    ["confirmed", { status: "CONFIRMED", directorOverrideResult: null }],
    ["overridden", { status: "OVERRIDDEN", directorOverrideResult: "4SN=" }],
    [
      "missed by an absent pair",
      { status: "ABSENT", directorOverrideResult: null },
    ],
    [
      "ruled without a status change",
      { status: "NOT_PLAYED", directorOverrideResult: "A60/40" },
    ],
  ])("refuses a board already %s", async (_why, state) => {
    vi.mocked(getBoardState).mockResolvedValueOnce(state);
    const { cb } = await submit();
    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: "This board already has a result",
    });
    expect(createBoardSubmission).not.toHaveBeenCalled();
  });

  it("keeps a ruling made while the players were entering, and moves them on", async () => {
    vi.mocked(findBoardSubmissions).mockResolvedValue([
      submission("NS", 1, "3NTN="),
      submission("EW", 1, "3NTN="),
    ] as any);
    vi.mocked(confirmBoardResult).mockResolvedValueOnce(false);
    const { cb, io } = await submit();
    expect(cb).toHaveBeenCalledWith({ success: true, data: undefined });
    expect(deleteBoardSubmissions).toHaveBeenCalledWith("g1", "A", 1, 1);
    expect(io._emit).toHaveBeenCalledWith(SocketEvents.SCHEDULE_CHANGED, {
      gameId: "g1",
    });
    expect(io._emit).not.toHaveBeenCalledWith(
      SocketEvents.BOARD_CONFIRMED,
      expect.anything(),
    );
    expect(broadcastResultsChanged).not.toHaveBeenCalled();
    expect(mockLog.warn).toHaveBeenCalled();
  });

  it("stores a pending submission and returns success", async () => {
    const socket = makeSocket();
    const io = makeIo();
    registerSubmitResultHandler(socket, io);

    const handler = socket.on.mock.calls[0][1];
    const cb = vi.fn();

    await handler(
      {
        gameId: "g1",
        seat: "A1NS",
        token: "tok",
        roundNumber: 1,
        tableNumber: 1,
        boardNumber: 1,
        result: "3NTN=",
      },
      cb,
    );

    expect(createBoardSubmission).toHaveBeenCalledWith(
      "g1",
      expect.objectContaining({
        section: "A",
        roundNumber: 1,
        tableNumber: 1,
        boardNumber: 1,
        side: "NS",
        result: "3NTN=",
      }),
    );
    expect(cb).toHaveBeenCalledWith({ success: true, data: undefined });
    // Only one side submitted, so no board event.
    expect(io._emit).not.toHaveBeenCalled();
  });

  it("submits from the side the pair sits on this board, not its seat's direction", async () => {
    // Team 2's "North/South" pair sits East/West in a head-to-head's second
    // stanza.
    vi.mocked(seatSideAtBoard).mockResolvedValueOnce("EW");
    const socket = makeSocket();
    registerSubmitResultHandler(socket, makeIo());
    const handler = socket.on.mock.calls[0][1];
    await handler(
      {
        gameId: "g1",
        seat: "A2NS",
        token: "tok",
        roundNumber: 2,
        tableNumber: 1,
        boardNumber: 13,
        result: "3NTN=",
      },
      vi.fn(),
    );
    expect(seatSideAtBoard).toHaveBeenCalledWith(mockDb, "A2NS", {
      section: "A",
      roundNumber: 2,
      tableNumber: 1,
      boardNumber: 13,
    });
    expect(createBoardSubmission).toHaveBeenCalledWith(
      "g1",
      expect.objectContaining({ side: "EW" }),
    );
  });
  it("confirms result when both NS and EW agree", async () => {
    vi.mocked(findBoardSubmissions).mockResolvedValue([
      submission("NS", 1, "4HS+1"),
      submission("EW", 1, "4HS+1"),
    ] as any);

    const socket = makeSocket();
    const io = makeIo();
    registerSubmitResultHandler(socket, io);

    const handler = socket.on.mock.calls[0][1];
    const cb = vi.fn();

    await handler(
      {
        gameId: "g3",
        seat: "A1EW",
        token: "tok",
        roundNumber: 1,
        tableNumber: 1,
        boardNumber: 1,
        result: "4HS+1",
      },
      cb,
    );

    expect(cb).toHaveBeenCalledWith({ success: true, data: undefined });
    expect(io._emit).toHaveBeenCalledWith(
      SocketEvents.BOARD_CONFIRMED,
      expect.objectContaining({
        gameId: "g3",
        roundNumber: 1,
        tableNumber: 1,
        boardNumber: 1,
        result: "4HS+1",
      }),
    );
    expect(io._emit).toHaveBeenCalledWith(
      SocketEvents.BOARD_RESULT_UPDATED,
      expect.objectContaining({
        gameId: "g3",
        roundNumber: 1,
        tableNumber: 1,
        boardNumber: 1,
      }),
    );
    expect(deleteBoardSubmissions).toHaveBeenCalledWith("g3", "A", 1, 1);
  });

  it("emits BOARD_MISMATCH when results disagree", async () => {
    vi.mocked(findBoardSubmissions).mockResolvedValue([
      submission("NS", 3, "3NTN="),
      submission("EW", 3, "3NTN-1"),
    ] as any);

    const socket = makeSocket();
    const io = makeIo();
    registerSubmitResultHandler(socket, io);

    const handler = socket.on.mock.calls[0][1];

    await handler(
      {
        gameId: "g4",
        seat: "A1EW",
        token: "tok",
        roundNumber: 2,
        tableNumber: 1,
        boardNumber: 3,
        result: "3NTN-1",
      },
      vi.fn(),
    );

    expect(io._emit).toHaveBeenCalledWith(
      SocketEvents.BOARD_MISMATCH,
      expect.objectContaining({
        gameId: "g4",
        roundNumber: 2,
        tableNumber: 1,
        nsResult: "3NTN=",
        ewResult: "3NTN-1",
      }),
    );
  });

  it("emits BOARD_MISMATCH when board numbers disagree", async () => {
    vi.mocked(findBoardSubmissions).mockResolvedValue([
      submission("NS", 1, "2SN+1"),
      submission("EW", 2, "2SN+1"),
    ] as any);

    const socket = makeSocket();
    const io = makeIo();
    registerSubmitResultHandler(socket, io);

    const handler = socket.on.mock.calls[0][1];

    await handler(
      {
        gameId: "g5",
        seat: "A2EW",
        token: "tok",
        roundNumber: 1,
        tableNumber: 2,
        boardNumber: 2,
        result: "2SN+1",
      },
      vi.fn(),
    );

    expect(io._emit).toHaveBeenCalledWith(
      SocketEvents.BOARD_MISMATCH,
      expect.objectContaining({
        gameId: "g5",
        nsBoardNumber: 1,
        ewBoardNumber: 2,
      }),
    );
  });

  it("returns error on internal failure", async () => {
    vi.mocked(createBoardSubmission).mockRejectedValueOnce(
      new Error("DB fail"),
    );

    const socket = makeSocket();
    const io = makeIo();
    registerSubmitResultHandler(socket, io);

    const handler = socket.on.mock.calls[0][1];
    const cb = vi.fn();

    await handler(
      {
        gameId: "g6",
        seat: "A1NS",
        token: "tok",
        roundNumber: 1,
        tableNumber: 1,
        boardNumber: 1,
        result: "1NTN=",
      },
      cb,
    );

    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: "Failed to submit result",
    });
  });

  it("acks success exactly once even if the downstream broadcast throws", async () => {
    // Both sides agree → the handler confirms then broadcasts. If the broadcast
    // fails AFTER the submitter was already acked, it must be logged but must
    // NOT re-ack the submitter (previously produced a success+failure double ack).
    vi.mocked(findBoardSubmissions).mockResolvedValue([
      submission("NS", 1, "4HS+1"),
      submission("EW", 1, "4HS+1"),
    ] as any);
    vi.mocked(broadcastResultsChanged).mockRejectedValueOnce(
      new Error("broadcast blew up"),
    );

    const socket = makeSocket();
    const io = makeIo();
    registerSubmitResultHandler(socket, io);

    const handler = socket.on.mock.calls[0][1];
    const cb = vi.fn();

    await handler(
      {
        gameId: "g8",
        seat: "A1EW",
        token: "tok",
        roundNumber: 1,
        tableNumber: 1,
        boardNumber: 1,
        result: "4HS+1",
      },
      cb,
    );

    // Exactly one ack, and it is the success one.
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith({ success: true, data: undefined });
    // The downstream failure was logged (via the wrapper), not re-acked.
    expect(mockLog.error).toHaveBeenCalled();
  });

  it("rejects when assertPlayer fails and stores/broadcasts nothing", async () => {
    // Simulate a wrong/missing token: assertPlayer rejects via the callback.
    vi.mocked(assertPlayer).mockImplementation(
      async (_gameId, _seat, _token, cb?: any) => {
        cb?.({ success: false, error: "Unauthorized" });
        return false;
      },
    );

    const socket = makeSocket();
    const io = makeIo();
    registerSubmitResultHandler(socket, io);

    const handler = socket.on.mock.calls[0][1];
    const cb = vi.fn();

    await handler(
      {
        gameId: "g7",
        seat: "A1NS",
        token: "wrong",
        roundNumber: 1,
        tableNumber: 1,
        boardNumber: 1,
        result: "3NTN=",
      },
      cb,
    );

    expect(assertPlayer).toHaveBeenCalledWith(
      "g7",
      "A1NS",
      "wrong",
      expect.any(Function),
    );
    expect(cb).toHaveBeenCalledWith({ success: false, error: "Unauthorized" });
    // Nothing stored, nothing broadcast.
    expect(createBoardSubmission).not.toHaveBeenCalled();
    expect(io._emit).not.toHaveBeenCalled();
  });
});
