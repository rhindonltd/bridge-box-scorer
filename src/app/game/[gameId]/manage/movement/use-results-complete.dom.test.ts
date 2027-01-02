import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
const live = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-live-game-data", () => ({ useLiveGameData: live }));
import { useResultsComplete } from "./use-results-complete";
const answer = (data: unknown, isLoading = false) =>
  live.mockReturnValue({ data, isLoading, error: undefined });
describe("useResultsComplete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    answer({ playableBoards: 4, finalizedBoards: 4, allResultsIn: true });
  });
  it("reads the results summary, again as results come in and the setup changes", () => {
    renderHook(() => useResultsComplete("g1"));
    expect(live).toHaveBeenCalledWith(
      "g1",
      "/api/games/g1/results-summary",
      expect.any(Function),
      { topics: ["game", "results"] },
    );
  });
  it("reports complete when all playable boards are finalized", () => {
    const { result } = renderHook(() => useResultsComplete("g1"));
    expect(result.current.allResultsIn).toBe(true);
  });
  it("reports not complete when results are outstanding", () => {
    answer({ playableBoards: 4, finalizedBoards: 3, allResultsIn: false });
    const { result } = renderHook(() => useResultsComplete("g1"));
    expect(result.current.allResultsIn).toBe(false);
  });
  it("defaults to not complete when there is no data yet", () => {
    answer(undefined, true);
    const { result } = renderHook(() => useResultsComplete("g1"));
    expect(result.current.allResultsIn).toBe(false);
    expect(result.current.isLoading).toBe(true);
  });
});
