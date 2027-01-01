import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/socket/websocket", () => ({ getIO: vi.fn() }));

import { getIO } from "@/socket/websocket";
import { SocketEvents } from "@/socket/socket-events";
import { notifyGameChanged, notifyGamesChanged } from "./game-changed";

/** A stand-in server: `to(room).emit` and the global `emit` recorded apart. */
function makeIo() {
  const roomEmit = vi.fn();
  return {
    to: vi.fn(() => ({ emit: roomEmit })),
    emit: vi.fn(),
    _roomEmit: roomEmit,
  } as any;
}

describe("notifyGameChanged", () => {
  beforeEach(() => vi.clearAllMocks());

  it("tells the game's room which topics changed, and nothing more", () => {
    const io = makeIo();
    notifyGameChanged("g1", ["game", "results"], io);
    expect(io.to).toHaveBeenCalledWith("game:g1");
    expect(io._roomEmit.mock.calls).toEqual([
      [
        SocketEvents.GAME_CHANGED,
        { gameId: "g1", topics: ["game", "results"] },
      ],
    ]);
  });

  it("names the sections when the change is known to touch only those", () => {
    const io = makeIo();
    notifyGameChanged("g1", ["results"], io, ["B"]);
    expect(io._roomEmit.mock.calls).toEqual([
      [
        SocketEvents.GAME_CHANGED,
        { gameId: "g1", topics: ["results"], sections: ["B"] },
      ],
    ]);
  });

  it("uses the running server when none is passed (an HTTP route)", () => {
    const io = makeIo();
    vi.mocked(getIO).mockReturnValueOnce(io);
    notifyGameChanged("g1", ["participants"]);
    expect(io.to).toHaveBeenCalledWith("game:g1");
  });

  it("does nothing when there is no socket server (a script, a test)", () => {
    vi.mocked(getIO).mockReturnValueOnce(null);
    expect(() => notifyGameChanged("g1", ["results"])).not.toThrow();
    expect(() => notifyGameChanged("g1", ["results"], null)).not.toThrow();
  });
});

describe("notifyGamesChanged", () => {
  beforeEach(() => vi.clearAllMocks());

  it("tells every connected device, with nothing attached", () => {
    const io = makeIo();
    notifyGamesChanged(io);
    expect(io.to).not.toHaveBeenCalled();
    expect(io.emit.mock.calls).toEqual([[SocketEvents.GAMES_CHANGED]]);
  });

  it("uses the running server when none is passed, and does nothing without one", () => {
    const io = makeIo();
    vi.mocked(getIO).mockReturnValueOnce(io).mockReturnValueOnce(null);
    notifyGamesChanged();
    expect(io.emit).toHaveBeenCalledWith(SocketEvents.GAMES_CHANGED);
    expect(() => notifyGamesChanged()).not.toThrow();
  });
});
