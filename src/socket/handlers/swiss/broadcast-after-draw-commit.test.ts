import { describe, it, expect, vi } from "vitest";
vi.mock("@/socket/broadcast/game-changed", () => ({
  notifyGameChanged: vi.fn(),
}));
vi.mock("@/socket/handlers/swiss/resume-timer-after-draw", () => ({
  resumeTimerAfterDraw: vi.fn(),
}));
import { notifyGameChanged } from "@/socket/broadcast/game-changed";
import { resumeTimerAfterDraw } from "@/socket/handlers/swiss/resume-timer-after-draw";
import { broadcastAfterDrawCommit } from "./broadcast-after-draw-commit";
describe("broadcastAfterDrawCommit", () => {
  it("tells the game's room its setup and results changed, then resumes the timer", async () => {
    const io = { to: vi.fn(() => ({ emit: vi.fn() })) } as any;
    await broadcastAfterDrawCommit(io, "g1", "A");
    expect(notifyGameChanged).toHaveBeenCalledWith(
      "g1",
      ["game", "results"],
      io,
    );
    expect(resumeTimerAfterDraw).toHaveBeenCalledWith(io, "g1", "A");
    expect(
      vi.mocked(notifyGameChanged).mock.invocationCallOrder[0],
    ).toBeLessThan(vi.mocked(resumeTimerAfterDraw).mock.invocationCallOrder[0]);
  });
});
