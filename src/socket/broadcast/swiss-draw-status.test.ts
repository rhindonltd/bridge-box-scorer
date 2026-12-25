import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/db/games", () => ({ getDb: vi.fn() }));
vi.mock("@/db/game-index/queries/find-game-by-id", () => ({
  findGameById: vi.fn(),
}));
vi.mock("@/services/swiss-draw-status-service", () => ({
  readSwissDrawStatus: vi.fn(),
}));

import { getDb } from "@/db/games";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { readSwissDrawStatus } from "@/services/swiss-draw-status-service";
import { DirectorRooms } from "@/socket/rooms";
import { SocketEvents } from "@/socket/socket-events";
import { pushSwissDrawStatus } from "./swiss-draw-status";

const status = { section: "A", round: 2, nextRound: 3, ready: true } as const;

/** An io whose director room for g1 has `directors` devices in it. */
function makeIo(directors: number) {
  const emit = vi.fn();
  const rooms = new Map<string, Set<number>>();
  if (directors > 0) {
    rooms.set(
      DirectorRooms.game("g1"),
      new Set(Array.from({ length: directors }, (_, i) => i)),
    );
  }
  return {
    io: { to: vi.fn(() => ({ emit })), sockets: { adapter: { rooms } } },
    emit,
  } as any;
}

describe("pushSwissDrawStatus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findGameById).mockResolvedValue({ eventFormat: "SWISS" } as any);
    vi.mocked(getDb).mockResolvedValue({} as any);
    vi.mocked(readSwissDrawStatus).mockResolvedValue([status]);
  });

  it("sends each section's status to the game's director room", async () => {
    const { io, emit } = makeIo(2);
    await pushSwissDrawStatus(io, "g1");
    expect(io.to).toHaveBeenCalledWith(DirectorRooms.game("g1"));
    expect(emit).toHaveBeenCalledWith(SocketEvents.SWISS_DRAW_STATUS, {
      gameId: "g1",
      statuses: [status],
    });
  });

  it("reads nothing when no director device is connected", async () => {
    const { io } = makeIo(0);
    await pushSwissDrawStatus(io, "g1");
    expect(findGameById).not.toHaveBeenCalled();
    expect(io.to).not.toHaveBeenCalled();
  });

  it("sends nothing for a game that is not a Swiss event", async () => {
    vi.mocked(findGameById).mockResolvedValue({
      eventFormat: "STANDARD",
    } as any);
    const { io } = makeIo(1);
    await pushSwissDrawStatus(io, "g1");
    expect(readSwissDrawStatus).not.toHaveBeenCalled();
    expect(io.to).not.toHaveBeenCalled();
  });

  it("sends nothing when the game's database is gone", async () => {
    vi.mocked(getDb).mockResolvedValue(null as any);
    const { io } = makeIo(1);
    await pushSwissDrawStatus(io, "g1");
    expect(io.to).not.toHaveBeenCalled();
  });
});
