import { describe, it, expect, vi, beforeEach } from "vitest";
// The game is open: the finalised guard (tested on its own) lets events through.
vi.mock("@/db/game-index/queries/is-game-finalised", () => ({
  isGameFinalised: vi.fn().mockResolvedValue(false),
}));
import { SocketEvents } from "@/socket/socket-events";
/**
 * The handler's own logic: the checks it makes before touching a board, and
 * what it tells devices for each thing `recordResultEntry` reports. Storing and
 * confirming, and the states that close a board, are `recordResultEntry`'s
 * (see its real-SQLite tests); two devices entering at once, on the real stack,
 * are in `submit-result.real-db.int.test.ts`.
 */
const mockDb = {};
vi.mock("@/db/games", () => ({
  getDb: vi.fn(() => mockDb),
}));
// The handler reads the target board's status; default to a board still
// waiting for the players. Individual tests override it.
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
vi.mock("@/db/games/actions/record-result-entry", () => ({
  recordResultEntry: vi.fn(),
}));
vi.mock("@/socket/handlers/results/broadcast-results", () => ({
  broadcastResultsChanged: vi.fn().mockResolvedValue(undefined),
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
import { getBoardState } from "@/db/games/queries/get-board-state";
import { getDb } from "@/db/games";
import { recordResultEntry } from "@/db/games/actions/record-result-entry";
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
/** The events the handler sent, in order, as [event, payload]. */
const emitted = (io: any) => io._emit.mock.calls as [string, any][];

describe("registerSubmitResultHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: token is valid. assertPlayer resolves true and does not touch cb.
    vi.mocked(assertPlayer).mockResolvedValue(true);
    // Default: only one side has entered, so no confirm or clash yet.
    vi.mocked(recordResultEntry).mockResolvedValue({ status: "pending" });
  });

  it("registers handler on SUBMIT_RESULT event", () => {
    const socket = makeSocket();
    registerSubmitResultHandler(socket, makeIo());
    expect(socket.on).toHaveBeenCalledWith(
      SocketEvents.SUBMIT_RESULT,
      expect.any(Function),
    );
  });

  describe("before storing anything", () => {
    it("rejects when assertPlayer fails and stores/broadcasts nothing", async () => {
      // A wrong or missing token: assertPlayer rejects via the callback.
      vi.mocked(assertPlayer).mockImplementation(
        async (_gameId, _seat, _token, cb?: any) => {
          cb?.({ success: false, error: "Unauthorized" });
          return false;
        },
      );
      const { cb, io } = await submit({ gameId: "g7", token: "wrong" });
      expect(assertPlayer).toHaveBeenCalledWith(
        "g7",
        "A1NS",
        "wrong",
        expect.any(Function),
      );
      expect(cb).toHaveBeenCalledWith({
        success: false,
        error: "Unauthorized",
      });
      expect(recordResultEntry).not.toHaveBeenCalled();
      expect(io._emit).not.toHaveBeenCalled();
    });

    it("refuses when the game no longer exists", async () => {
      vi.mocked(getDb).mockReturnValueOnce(null as never);
      const { cb } = await submit();
      expect(cb).toHaveBeenCalledWith({
        success: false,
        error: "Game not found",
      });
      expect(recordResultEntry).not.toHaveBeenCalled();
    });

    it("rejects a submission against a SIT_OUT board", async () => {
      vi.mocked(getBoardState).mockResolvedValueOnce({
        status: "SIT_OUT",
        directorOverrideResult: null,
      });
      const { cb } = await submit({
        roundNumber: 2,
        tableNumber: 3,
        boardNumber: 3,
      });
      expect(cb).toHaveBeenCalledWith({
        success: false,
        error: "This board is a sit-out",
      });
      expect(recordResultEntry).not.toHaveBeenCalled();
    });

    it("refuses a board that is not in play at that table", async () => {
      vi.mocked(getBoardState).mockResolvedValueOnce(null);
      const { cb } = await submit({ boardNumber: 99 });
      expect(cb).toHaveBeenCalledWith({
        success: false,
        error: "This board is not on your schedule",
      });
      expect(seatSideAtBoard).not.toHaveBeenCalled();
      expect(recordResultEntry).not.toHaveBeenCalled();
    });

    it("refuses a board the pair does not play", async () => {
      vi.mocked(seatSideAtBoard).mockResolvedValueOnce(null);
      const { cb } = await submit({ tableNumber: 4 });
      expect(cb).toHaveBeenCalledWith({
        success: false,
        error: "This board is not on your schedule",
      });
      expect(recordResultEntry).not.toHaveBeenCalled();
    });
  });

  it("records the entry from the side the pair sits on this board, not its seat's direction", async () => {
    // Team 2's "North/South" pair sits East/West in a head-to-head's second
    // stanza.
    vi.mocked(seatSideAtBoard).mockResolvedValueOnce("EW");
    await submit({
      seat: "A2NS",
      roundNumber: 2,
      tableNumber: 1,
      boardNumber: 13,
      lead: "SA",
    });
    expect(seatSideAtBoard).toHaveBeenCalledWith(mockDb, "A2NS", {
      section: "A",
      roundNumber: 2,
      tableNumber: 1,
      boardNumber: 13,
    });
    expect(recordResultEntry).toHaveBeenCalledWith(mockDb, {
      section: "A",
      roundNumber: 2,
      tableNumber: 1,
      boardNumber: 13,
      side: "EW",
      result: "3NTN=",
      lead: "SA",
    });
  });

  it("records a missing lead as no lead", async () => {
    await submit();
    expect(vi.mocked(recordResultEntry).mock.calls[0][1].lead).toBeNull();
  });

  it("acks success and tells nobody while the other pair has not entered", async () => {
    const { cb, io } = await submit();
    expect(cb).toHaveBeenCalledWith({ success: true, data: undefined });
    expect(io._emit).not.toHaveBeenCalled();
    expect(broadcastResultsChanged).not.toHaveBeenCalled();
  });

  it("emits BOARD_MISMATCH to the game when the entries disagree", async () => {
    vi.mocked(recordResultEntry).mockResolvedValueOnce({
      status: "mismatch",
      ns: { boardNumber: 3, result: "3NTN=" as never, lead: "SA" },
      ew: { boardNumber: 4, result: "3NTN-1" as never, lead: null },
    });
    const { cb, io } = await submit({
      gameId: "g4",
      seat: "A1EW",
      roundNumber: 2,
      boardNumber: 3,
    });
    expect(cb).toHaveBeenCalledWith({ success: true, data: undefined });
    expect(io.to).toHaveBeenCalledWith("game:g4");
    expect(emitted(io)).toEqual([
      [
        SocketEvents.BOARD_MISMATCH,
        {
          gameId: "g4",
          section: "A",
          roundNumber: 2,
          tableNumber: 1,
          nsBoardNumber: 3,
          nsResult: "3NTN=",
          nsLead: "SA",
          ewBoardNumber: 4,
          ewResult: "3NTN-1",
          ewLead: null,
        },
      ],
    ]);
    expect(broadcastResultsChanged).not.toHaveBeenCalled();
  });

  it("announces a confirmed result: BOARD_CONFIRMED, then BOARD_RESULT_UPDATED, then the results", async () => {
    vi.mocked(recordResultEntry).mockResolvedValueOnce({
      status: "confirmed",
      boardNumber: 1,
      result: "4HS+1" as never,
      lead: null,
    });
    const order: string[] = [];
    const io = makeIo();
    io._emit.mockImplementation((event: string) => order.push(event));
    vi.mocked(broadcastResultsChanged).mockImplementationOnce(async () => {
      order.push("results");
    });
    const socket = makeSocket();
    registerSubmitResultHandler(socket, io);
    const cb = vi.fn();
    await socket.on.mock.calls[0][1](
      { ...payload, gameId: "g3", seat: "A1EW", result: "4HS+1" },
      cb,
    );

    expect(cb).toHaveBeenCalledWith({ success: true, data: undefined });
    expect(emitted(io)).toEqual([
      [
        SocketEvents.BOARD_CONFIRMED,
        {
          gameId: "g3",
          section: "A",
          roundNumber: 1,
          tableNumber: 1,
          boardNumber: 1,
          result: "4HS+1",
        },
      ],
      [
        SocketEvents.BOARD_RESULT_UPDATED,
        { gameId: "g3", roundNumber: 1, tableNumber: 1, boardNumber: 1 },
      ],
    ]);
    expect(broadcastResultsChanged).toHaveBeenCalledWith(io, "g3", 1);
    expect(order).toEqual([
      SocketEvents.BOARD_CONFIRMED,
      SocketEvents.BOARD_RESULT_UPDATED,
      "results",
    ]);
  });

  it("refuses an entry for a board that no longer takes entries, and tells nobody", async () => {
    // The board's result is in, or the director ruled: the transaction stored
    // nothing. The ruling itself already moved the pairs on (BOARD_RULED), so
    // the game is NOT told its schedule changed, as it was before Task 3.
    vi.mocked(recordResultEntry).mockResolvedValueOnce({ status: "closed" });
    const { cb, io } = await submit();
    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: "This board already has a result",
    });
    expect(io._emit).not.toHaveBeenCalled();
    expect(broadcastResultsChanged).not.toHaveBeenCalled();
  });

  it("reports a failure to store the entry, and tells nobody", async () => {
    vi.mocked(recordResultEntry).mockRejectedValueOnce(new Error("DB fail"));
    const { cb, io } = await submit({ gameId: "g6", result: "1NTN=" });
    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: "Failed to submit result",
    });
    expect(mockLog.error).toHaveBeenCalled();
    expect(io._emit).not.toHaveBeenCalled();
  });

  it("acks success exactly once even if the downstream broadcast throws", async () => {
    // The entry is committed and acked; a failure telling devices afterwards
    // must be logged, never turned into a second (failure) ack.
    vi.mocked(recordResultEntry).mockResolvedValueOnce({
      status: "confirmed",
      boardNumber: 1,
      result: "4HS+1" as never,
      lead: null,
    });
    vi.mocked(broadcastResultsChanged).mockRejectedValueOnce(
      new Error("broadcast blew up"),
    );
    const { cb } = await submit({ gameId: "g8", seat: "A1EW" });
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith({ success: true, data: undefined });
    expect(mockLog.error).toHaveBeenCalled();
  });
});
