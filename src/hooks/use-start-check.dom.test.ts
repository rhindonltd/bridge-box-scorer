import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
const live = vi.hoisted(() => vi.fn());
const mutate = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-live-game-data", () => ({ useLiveGameData: live }));
import { useStartCheck } from "./use-start-check";
const answer = (data: unknown, error?: Error) =>
  live.mockReturnValue({ data, isLoading: false, error, mutate });
describe("useStartCheck", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    answer({ canStart: true, problems: [], sitOutSeat: "3EW" });
  });
  it("reads the start check, again when the setup or the seating changes", () => {
    renderHook(() => useStartCheck("g1"));
    expect(live).toHaveBeenCalledWith(
      "g1",
      "/api/games/g1/start-check",
      expect.any(Function),
      { topics: ["game", "participants"] },
    );
  });
  it("exposes canStart, problems and sitOutSeat from the response", () => {
    const { result } = renderHook(() => useStartCheck("g1"));
    expect(result.current.canStart).toBe(true);
    expect(result.current.problems).toEqual([]);
    expect(result.current.sitOutSeat).toBe("3EW");
  });
  it("defaults to canStart false when there is no data yet", () => {
    answer(undefined);
    const { result } = renderHook(() => useStartCheck("g1"));
    expect(result.current.canStart).toBe(false);
    expect(result.current.problems).toEqual([]);
    expect(result.current.sitOutSeat).toBeNull();
  });
  it("reports failed only when the check has no answer to show", () => {
    answer(undefined, new Error("offline"));
    expect(renderHook(() => useStartCheck("g1")).result.current.failed).toBe(
      true,
    );
    // A failed re-check keeps the last answer: nothing has failed to show.
    answer({ canStart: true, problems: [], sitOutSeat: null }, new Error("x"));
    expect(renderHook(() => useStartCheck("g1")).result.current.failed).toBe(
      false,
    );
  });
  it("rechecks on request", () => {
    renderHook(() => useStartCheck("g1")).result.current.recheck();
    expect(mutate).toHaveBeenCalledTimes(1);
  });
});
