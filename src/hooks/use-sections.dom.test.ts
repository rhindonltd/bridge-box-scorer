import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
const live = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-live-game-data", () => ({ useLiveGameData: live }));
vi.mock("@/lib/client/fetcher", () => ({ fetcher: vi.fn() }));
import { fetcher } from "@/lib/client/fetcher";
import { useSections } from "./use-sections";
describe("useSections", () => {
  beforeEach(() => vi.clearAllMocks());
  it("reads the game's sections, again whenever the game's setup changes", () => {
    live.mockReturnValue({ data: undefined, isLoading: true });
    renderHook(() => useSections("g1"));
    expect(live).toHaveBeenCalledWith("g1", "/api/games/g1/sections", fetcher, {
      topics: ["game"],
    });
  });
  it("returns the fetched sections", () => {
    live.mockReturnValue({
      data: { sections: [{ section: "A" }, { section: "B" }] },
      isLoading: false,
      error: undefined,
    });
    const { result } = renderHook(() => useSections("g1"));
    expect(result.current.sections).toEqual([
      { section: "A" },
      { section: "B" },
    ]);
    expect(result.current.isLoading).toBe(false);
  });
  it("defaults to an empty array when there is no data", () => {
    live.mockReturnValue({
      data: undefined,
      isLoading: true,
      error: undefined,
    });
    const { result } = renderHook(() => useSections("g1"));
    expect(result.current.sections).toEqual([]);
    expect(result.current.isLoading).toBe(true);
  });
});
