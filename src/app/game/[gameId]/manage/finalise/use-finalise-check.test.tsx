import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
const live = vi.hoisted(() => vi.fn());
const mutate = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-live-game-data", () => ({ useLiveGameData: live }));
import { useFinaliseCheck } from "./use-finalise-check";
const answer = (data: unknown, error?: Error) =>
  live.mockReturnValue({ data, isLoading: data === undefined, error, mutate });
describe("useFinaliseCheck", () => {
  beforeEach(() => vi.clearAllMocks());
  it("reads the finalise check, again as results come in and the setup changes", () => {
    answer(undefined);
    renderHook(() => useFinaliseCheck("g1"));
    expect(live).toHaveBeenCalledWith(
      "g1",
      "/api/games/g1/finalise-check",
      expect.any(Function),
      { topics: ["game", "results"] },
    );
  });
  it("returns the check result", () => {
    answer({
      canFinalise: false,
      problems: [{ code: "RESULTS_OUTSTANDING", message: "x" }],
    });
    const { result } = renderHook(() => useFinaliseCheck("g1"));
    expect(result.current.canFinalise).toBe(false);
    expect(result.current.problems).toHaveLength(1);
    expect(result.current.failed).toBe(false);
  });
  it("defaults to cannot-finalise while loading", () => {
    answer(undefined);
    const { result } = renderHook(() => useFinaliseCheck("g1"));
    expect(result.current.canFinalise).toBe(false);
    expect(result.current.problems).toEqual([]);
  });
  it("reports a failed check, and rechecks on request", () => {
    answer(undefined, new Error("offline"));
    const { result } = renderHook(() => useFinaliseCheck("g1"));
    expect(result.current.failed).toBe(true);
    result.current.recheck();
    expect(mutate).toHaveBeenCalledTimes(1);
  });
});
