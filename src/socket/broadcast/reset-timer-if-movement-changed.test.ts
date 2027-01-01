import { describe, it, expect, vi, beforeEach } from "vitest";
const mockGetIO = vi.fn();
vi.mock("@/socket/websocket", () => ({ getIO: () => mockGetIO() }));
const mockClearSectionTimer = vi.fn();
vi.mock("@/services/timer/clear-section-timer", () => ({
  clearSectionTimer: (...a: unknown[]) => mockClearSectionTimer(...a),
}));
const mockBroadcastTimerCleared = vi.fn();
vi.mock("@/socket/handlers/timer/broadcast-timer", () => ({
  broadcastTimerCleared: (...a: unknown[]) => mockBroadcastTimerCleared(...a),
}));
import { resetTimerIfMovementChanged } from "./reset-timer-if-movement-changed";
const mitchell = {
  source: "MITCHELL" as const,
  mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
};
const spec = { source: "SPEC" as const, specId: 1, boardsPerRound: 3 };
describe("resetTimerIfMovementChanged", () => {
  beforeEach(() => vi.clearAllMocks());
  it("removes the section's timer, then tells its timer room, when the movement changed", async () => {
    const io = { to: vi.fn() };
    mockGetIO.mockReturnValue(io);
    await resetTimerIfMovementChanged("g1", "A", spec, mitchell);
    expect(mockClearSectionTimer).toHaveBeenCalledWith("g1", "A");
    expect(mockBroadcastTimerCleared).toHaveBeenCalledWith(io, "g1", "A");
    expect(mockClearSectionTimer.mock.invocationCallOrder[0]).toBeLessThan(
      mockBroadcastTimerCleared.mock.invocationCallOrder[0],
    );
    // Only the timer's own channel: the caller notifies the game's screens.
    expect(io.to).not.toHaveBeenCalled();
  });
  it("leaves the timer alone when the movement is unchanged", async () => {
    mockGetIO.mockReturnValue({ to: vi.fn() });
    await resetTimerIfMovementChanged("g1", "A", mitchell, mitchell);
    expect(mockClearSectionTimer).not.toHaveBeenCalled();
    expect(mockBroadcastTimerCleared).not.toHaveBeenCalled();
  });
  it("still removes the timer when no socket server is running, and tells nobody", async () => {
    mockGetIO.mockReturnValue(null);
    await resetTimerIfMovementChanged("g1", "A", null, mitchell);
    expect(mockClearSectionTimer).toHaveBeenCalledWith("g1", "A");
    expect(mockBroadcastTimerCleared).not.toHaveBeenCalled();
  });
});
