import { describe, it, expect, vi, beforeEach } from "vitest";
// The game is open: the finalised guard (tested on its own) lets events through.
vi.mock("@/db/game-index/queries/is-game-finalised", () => ({
  isGameFinalised: vi.fn().mockResolvedValue(false),
}));

vi.mock("@/db/games", () => ({
  getDb: vi.fn(),
}));

vi.mock("@/db/games/tables/boards", () => ({
  boards: {
    section: "section",
    roundNumber: "roundNumber",
    tableNumber: "tableNumber",
    boardNumber: "boardNumber",
  },
}));

vi.mock("drizzle-orm", () => ({
  and: (...args: unknown[]) => ({ and: args }),
  eq: (a: unknown, b: unknown) => ({ eq: [a, b] }),
}));

vi.mock("@/socket/middleware/director-auth", () => ({
  assertDirector: vi.fn(),
}));

vi.mock("@/db/games/actions/delete-submissions", () => ({
  deleteSubmissionsForBoard: vi.fn(),
}));
vi.mock("@/socket/broadcast/game-changed", () => ({
  notifyGameChanged: vi.fn(),
}));

import { getDb } from "@/db/games";
import { assertDirector } from "@/socket/middleware/director-auth";
import { notifyGameChanged } from "@/socket/broadcast/game-changed";
import { deleteSubmissionsForBoard } from "@/db/games/actions/delete-submissions";
import { registerTravellerOverrideHandler } from "./traveller-override.handler";
import { SocketEvents } from "@/socket/socket-events";

function createMockSocket() {
  return { on: vi.fn() } as any;
}

function makeDb() {
  const where = vi.fn().mockResolvedValue({ changes: 1 });
  const set = vi.fn(() => ({ where }));
  const update = vi.fn(() => ({ set }));
  return { update, _set: set, _where: where };
}

const validPayload = {
  gameId: "g1",
  directorToken: "tok",
  section: "A",
  boardNumber: 3,
  roundNumber: 1,
  tableNumber: 2,
  result: "3NTN=",
};

describe("registerTravellerOverrideHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(assertDirector).mockReturnValue(true);
  });

  it("registers the override handler", () => {
    const socket = createMockSocket();
    registerTravellerOverrideHandler(socket, {} as any);
    expect(socket.on).toHaveBeenCalledWith(
      SocketEvents.OVERRIDE_RESULT_TRAVELLER,
      expect.any(Function),
    );
  });

  it("writes the override and broadcasts on success", async () => {
    const db = makeDb();
    vi.mocked(getDb).mockReturnValue(db as any);

    const socket = createMockSocket();
    const emit = vi.fn();
    const io = { to: vi.fn(() => ({ emit })) } as any;
    registerTravellerOverrideHandler(socket, io);

    const handler = socket.on.mock.calls[0][1];
    const cb = vi.fn();
    await handler(validPayload, cb);

    expect(db.update).toHaveBeenCalled();
    expect(db._set).toHaveBeenCalledWith({
      directorOverrideResult: "3NTN=",
      status: "OVERRIDDEN",
    });
    expect(cb).toHaveBeenCalledWith({ success: true, data: null });
    // The board is settled: its pending entries go and the table moves on.
    const board = {
      section: "A",
      roundNumber: 1,
      tableNumber: 2,
      boardNumber: 3,
    };
    expect(deleteSubmissionsForBoard).toHaveBeenCalledWith("g1", board);
    // One notice, to the board's section, once the entries are gone.
    expect(notifyGameChanged).toHaveBeenCalledTimes(1);
    expect(notifyGameChanged).toHaveBeenCalledWith("g1", ["results"], io, [
      board.section,
    ]);
    expect(
      vi.mocked(deleteSubmissionsForBoard).mock.invocationCallOrder[0],
    ).toBeLessThan(vi.mocked(notifyGameChanged).mock.invocationCallOrder[0]);
  });

  it("rejects a non-director", async () => {
    vi.mocked(assertDirector).mockReturnValue(false);

    const socket = createMockSocket();
    registerTravellerOverrideHandler(socket, {} as any);

    const handler = socket.on.mock.calls[0][1];
    const cb = vi.fn();
    await handler(validPayload, cb);

    expect(getDb).not.toHaveBeenCalled();
    expect(notifyGameChanged).not.toHaveBeenCalled();
  });

  it("rejects an invalid payload", async () => {
    const socket = createMockSocket();
    registerTravellerOverrideHandler(socket, {} as any);

    const handler = socket.on.mock.calls[0][1];
    const cb = vi.fn();
    await handler({ gameId: "g1" }, cb);

    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: expect.any(String),
    });
    expect(assertDirector).not.toHaveBeenCalled();
  });

  it("does not broadcast when the game db is missing", async () => {
    vi.mocked(getDb).mockReturnValue(null);

    const socket = createMockSocket();
    registerTravellerOverrideHandler(socket, {} as any);

    const handler = socket.on.mock.calls[0][1];
    const cb = vi.fn();
    await handler(validPayload, cb);

    expect(cb).toHaveBeenCalledWith({
      success: false,
      error: "Game not found",
    });
    expect(notifyGameChanged).not.toHaveBeenCalled();
  });
});
