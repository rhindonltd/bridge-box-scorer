import { describe, it, expect, vi } from "vitest";
vi.mock("@/socket/broadcast/game-changed", () => ({
  notifyGameChanged: vi.fn(),
}));
vi.mock("@/services/timer/accept-draw-in-timer", () => ({
  acceptDrawInTimer: vi.fn(),
}));
import { notifyGameChanged } from "@/socket/broadcast/game-changed";
import { acceptDrawInTimer } from "@/services/timer/accept-draw-in-timer";
import { broadcastAfterDrawCommit } from "./broadcast-after-draw-commit";
describe("broadcastAfterDrawCommit", () => {
  it("tells the game's room its setup and results changed, then tells the timer round 3 is drawn", async () => {
    const io = { to: vi.fn(() => ({ emit: vi.fn() })) } as any;
    await broadcastAfterDrawCommit(io, "g1", "A", 3);
    expect(notifyGameChanged).toHaveBeenCalledWith(
      "g1",
      ["game", "results"],
      io,
    );
    expect(acceptDrawInTimer).toHaveBeenCalledWith(
      "g1",
      "A",
      3,
      expect.any(Function),
    );
    // The timer is told through this server's timer room.
    const broadcast = vi.mocked(acceptDrawInTimer).mock.calls[0][3];
    broadcast("g1", "A", { phase: "move" } as never);
    expect(io.to).toHaveBeenCalledWith("game:g1:timer:A");
    expect(
      vi.mocked(notifyGameChanged).mock.invocationCallOrder[0],
    ).toBeLessThan(vi.mocked(acceptDrawInTimer).mock.invocationCallOrder[0]);
  });
});
