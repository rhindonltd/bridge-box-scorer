import { describe, it, expect, vi } from "vitest";

vi.mock("@/db/game-index/queries/find-game-by-id", () => ({
  findGameById: vi.fn(async () => ({ gameId: "g1" })),
}));
vi.mock("@/socket/handlers/results/broadcast-results", () => ({
  broadcastLeaderboardChanged: vi.fn(),
}));
vi.mock("@/socket/handlers/swiss/resume-timer-after-draw", () => ({
  resumeTimerAfterDraw: vi.fn(),
}));
vi.mock("@/socket/broadcast/swiss-draw-status", () => ({
  pushSwissDrawStatus: vi.fn(),
}));

import { pushSwissDrawStatus } from "@/socket/broadcast/swiss-draw-status";
import { resumeTimerAfterDraw } from "@/socket/handlers/swiss/resume-timer-after-draw";
import { broadcastAfterDrawCommit } from "./broadcast-after-draw-commit";

describe("broadcastAfterDrawCommit", () => {
  it("sends the new draw status to director devices after resuming the timer", async () => {
    const io = { to: vi.fn(() => ({ emit: vi.fn() })) } as any;
    await broadcastAfterDrawCommit(io, "g1", "A");
    expect(resumeTimerAfterDraw).toHaveBeenCalledWith(io, "g1", "A");
    expect(pushSwissDrawStatus).toHaveBeenCalledWith(io, "g1");
  });
});
