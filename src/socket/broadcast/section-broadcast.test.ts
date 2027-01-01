import { describe, it, expect, vi, beforeEach } from "vitest";
const mockGetIO = vi.fn();
vi.mock("@/socket/websocket", () => ({ getIO: () => mockGetIO() }));
const mockClearTimerState = vi.fn();
vi.mock("@/db/games/actions/clear-timer-state", () => ({
  clearTimerState: (...a: unknown[]) => mockClearTimerState(...a),
}));
const mockClearEngine = vi.fn();
vi.mock("@/services/timer/game-store", () => ({
  clearEngine: (...a: unknown[]) => mockClearEngine(...a),
}));
const mockBroadcastTimerCleared = vi.fn();
vi.mock("@/socket/handlers/timer/broadcast-timer", () => ({
  broadcastTimerCleared: (...a: unknown[]) => mockBroadcastTimerCleared(...a),
}));
import { resetTimerIfMovementChanged } from "./section-broadcast";
const mitchell = {
  source: "MITCHELL" as const,
  mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
};
describe("resetTimerIfMovementChanged", () => {
  beforeEach(() => vi.clearAllMocks());
  it("clears the section's timer and tells its timer room when the movement changed", async () => {
    const io = { to: vi.fn() };
    mockGetIO.mockReturnValue(io);
    const previous = { source: "SPEC" as const, specId: 1, boardsPerRound: 3 };
    await resetTimerIfMovementChanged("g1", "A", previous, mitchell);
    expect(mockClearTimerState).toHaveBeenCalledWith("g1", "A");
    expect(mockClearEngine).toHaveBeenCalledWith("g1", "A");
    expect(mockBroadcastTimerCleared).toHaveBeenCalledWith(io, "g1", "A");
    // Only the timer's own channel: the caller notifies the game's screens.
    expect(io.to).not.toHaveBeenCalled();
  });
  it("leaves the timer alone when the movement is unchanged", async () => {
    mockGetIO.mockReturnValue({ to: vi.fn() });
    await resetTimerIfMovementChanged("g1", "A", mitchell, mitchell);
    expect(mockClearTimerState).not.toHaveBeenCalled();
    expect(mockClearEngine).not.toHaveBeenCalled();
    expect(mockBroadcastTimerCleared).not.toHaveBeenCalled();
  });
  it("does nothing when the server is not running", async () => {
    mockGetIO.mockReturnValue(null);
    await resetTimerIfMovementChanged("g1", "A", null, mitchell);
    expect(mockClearTimerState).not.toHaveBeenCalled();
  });
});
