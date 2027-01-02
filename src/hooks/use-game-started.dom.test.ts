import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
const live = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-live-game-data", () => ({ useLiveGameData: live }));
import { useGameStarted } from "./use-game-started";
const answer = (data: unknown, isLoading = false) =>
  live.mockReturnValue({ data, isLoading, error: undefined });
describe("useGameStarted", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    answer({ boards: [1, 2, 3] });
  });
  it("reads the game's boards, again whenever the game's setup changes", () => {
    renderHook(() => useGameStarted("g1"));
    expect(live).toHaveBeenCalledWith(
      "g1",
      "/api/games/g1/boards",
      expect.any(Function),
      { topics: ["game"] },
    );
  });
  it("reports started when boards have been dealt", () => {
    const { result } = renderHook(() => useGameStarted("g1"));
    expect(result.current.started).toBe(true);
  });
  it("reports not started when the board list is empty", () => {
    answer({ boards: [] });
    const { result } = renderHook(() => useGameStarted("g1"));
    expect(result.current.started).toBe(false);
  });
  it("defaults to not started when there is no data yet", () => {
    answer(undefined, true);
    const { result } = renderHook(() => useGameStarted("g1"));
    expect(result.current.started).toBe(false);
    expect(result.current.isLoading).toBe(true);
  });
});
