import { describe, it, expect, vi, beforeEach } from "vitest";
// The game is open: the finalised guard (tested on its own) lets events through.
vi.mock("@/db/game-index/queries/is-game-finalised", () => ({
  isGameFinalised: vi.fn().mockResolvedValue(false),
}));
import { SocketEvents } from "@/socket/socket-events";

vi.mock("@/socket/middleware/participant-auth", () => ({
  assertPlayer: vi.fn(),
}));
vi.mock("@/db/games", () => ({ getDb: vi.fn() }));
vi.mock("@/db/games/queries/get-board-state", () => ({
  getBoardState: vi.fn(),
}));
vi.mock("@/db/games/actions/delete-submissions", () => ({
  deleteSideSubmission: vi.fn(),
}));
vi.mock("@/db/games/queries/seat-side", () => ({
  seatSideAtBoard: vi.fn(),
}));

import { assertPlayer } from "@/socket/middleware/participant-auth";
import { getDb } from "@/db/games";
import { getBoardState } from "@/db/games/queries/get-board-state";
import { deleteSideSubmission } from "@/db/games/actions/delete-submissions";
import { seatSideAtBoard } from "@/db/games/queries/seat-side";
import { registerWithdrawSubmissionHandler } from "./withdraw-submission.handler";

function makeSocket() {
  return { data: {}, id: "test", on: vi.fn() } as any;
}
function makeIo() {
  return { to: vi.fn(() => ({ emit: vi.fn() })) } as any;
}
function getHandler(socket: any) {
  const call = socket.on.mock.calls.find(
    (c: any) => c[0] === SocketEvents.WITHDRAW_SUBMISSION,
  );
  return call![1] as (
    payload: unknown,
    cb: (r: unknown) => void,
  ) => Promise<void>;
}

const payload = {
  gameId: "g1",
  seat: "A3EW",
  token: "tok",
  roundNumber: 2,
  tableNumber: 3,
  boardNumber: 5,
};

describe("registerWithdrawSubmissionHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(assertPlayer).mockResolvedValue(true);
    vi.mocked(getDb).mockResolvedValue({} as never);
    vi.mocked(getBoardState).mockResolvedValue({
      status: "PENDING_CONFIRMATION",
      directorOverrideResult: null,
    });
    vi.mocked(seatSideAtBoard).mockResolvedValue("EW");
    vi.mocked(deleteSideSubmission).mockResolvedValue(undefined as never);
  });

  it("deletes only the caller's side while the board is unconfirmed", async () => {
    const socket = makeSocket();
    registerWithdrawSubmissionHandler(socket, makeIo());
    const cb = vi.fn();

    await getHandler(socket)(payload, cb);

    expect(assertPlayer).toHaveBeenCalledWith(
      "g1",
      "A3EW",
      "tok",
      expect.any(Function),
    );
    expect(deleteSideSubmission).toHaveBeenCalledWith("g1", "A", 3, 2, "EW");
    expect(cb).toHaveBeenCalledWith({ success: true, data: undefined });
  });

  it("withdraws from the side the pair sits on this board", async () => {
    vi.mocked(seatSideAtBoard).mockResolvedValueOnce("NS");
    const socket = makeSocket();
    registerWithdrawSubmissionHandler(socket, makeIo());
    await getHandler(socket)(payload, vi.fn());
    expect(deleteSideSubmission).toHaveBeenCalledWith("g1", "A", 3, 2, "NS");
  });
  it("does nothing when the token isn't authorised", async () => {
    vi.mocked(assertPlayer).mockResolvedValue(false);
    const socket = makeSocket();
    registerWithdrawSubmissionHandler(socket, makeIo());

    await getHandler(socket)(payload, vi.fn());

    expect(deleteSideSubmission).not.toHaveBeenCalled();
  });

  it("reports an error when the game no longer exists", async () => {
    vi.mocked(getDb).mockResolvedValue(null as never);
    const socket = makeSocket();
    registerWithdrawSubmissionHandler(socket, makeIo());
    const cb = vi.fn();
    await getHandler(socket)(payload, cb);
    expect(deleteSideSubmission).not.toHaveBeenCalled();
    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: "Game not found",
    });
  });
  it.each([
    ["no such board", null, "EW"],
    ["the pair is not on the board", { status: "NOT_PLAYED" }, null],
  ] as const)("refuses when %s", async (_why, state, side) => {
    vi.mocked(getBoardState).mockResolvedValue(
      state && { ...state, directorOverrideResult: null },
    );
    vi.mocked(seatSideAtBoard).mockResolvedValue(side);
    const socket = makeSocket();
    registerWithdrawSubmissionHandler(socket, makeIo());
    const cb = vi.fn();
    await getHandler(socket)(payload, cb);
    expect(deleteSideSubmission).not.toHaveBeenCalled();
    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: "This board is not on your schedule",
    });
  });
  it("refuses once the board is confirmed", async () => {
    vi.mocked(getBoardState).mockResolvedValue({
      status: "CONFIRMED",
      directorOverrideResult: null,
    });
    const socket = makeSocket();
    registerWithdrawSubmissionHandler(socket, makeIo());
    const cb = vi.fn();

    await getHandler(socket)(payload, cb);

    expect(deleteSideSubmission).not.toHaveBeenCalled();
    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: expect.stringContaining("already been confirmed"),
    });
  });

  it("rejects an invalid payload", async () => {
    const socket = makeSocket();
    registerWithdrawSubmissionHandler(socket, makeIo());
    const cb = vi.fn();

    await getHandler(socket)({ gameId: "g1" }, cb);

    expect(deleteSideSubmission).not.toHaveBeenCalled();
    expect(cb).toHaveBeenCalledWith(
      expect.objectContaining({ success: false }),
    );
  });
});
