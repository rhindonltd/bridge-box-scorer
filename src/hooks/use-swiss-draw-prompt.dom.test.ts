import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const live = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-live-game-data", () => ({ useLiveGameData: live }));
import { useSwissDrawPrompt } from "./use-swiss-draw-prompt";
const ready = { section: "A", round: 2, nextRound: 3, ready: true } as const;
const notReady = { ...ready, ready: false } as const;
const answer = (data: unknown) => live.mockReturnValue({ data });
describe("useSwissDrawPrompt", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    answer([notReady]);
  });
  it("reads the draw status as the director, again when results or the setup change", () => {
    renderHook(() => useSwissDrawPrompt("g1"));
    expect(live).toHaveBeenCalledWith(
      "g1",
      "/api/games/g1/swiss-draw-status",
      expect.any(Function),
      { topics: ["game", "results"] },
    );
  });
  it("prompts for a ready round", () => {
    answer([ready]);
    const { result } = renderHook(() => useSwissDrawPrompt("g1"));
    expect(result.current.prompt).toEqual(ready);
  });
  it("has no prompt while the round still has results to come", () => {
    const { result } = renderHook(() => useSwissDrawPrompt("g1"));
    expect(result.current.prompt).toBeNull();
  });
  it("closes the prompt when a fresh read says the round is no longer ready", () => {
    answer([ready]);
    const { result, rerender } = renderHook(() => useSwissDrawPrompt("g1"));
    expect(result.current.prompt).toEqual(ready);
    answer([notReady]);
    rerender();
    expect(result.current.prompt).toBeNull();
  });
  it("does not prompt again for a round already answered, even after a reload", () => {
    answer([ready]);
    const first = renderHook(() => useSwissDrawPrompt("g1"));
    act(() => first.result.current.markHandled(2));
    expect(first.result.current.prompt).toBeNull();
    first.unmount();
    const again = renderHook(() => useSwissDrawPrompt("g1"));
    expect(again.result.current.prompt).toBeNull();
    // The next round prompts as normal.
    answer([{ ...ready, round: 3, nextRound: 4 }]);
    again.rerender();
    expect(again.result.current.prompt).toMatchObject({ round: 3 });
  });
  it("stays quiet while the status has not been read (or the read failed)", () => {
    answer(undefined);
    const { result } = renderHook(() => useSwissDrawPrompt("g1"));
    expect(result.current.prompt).toBeNull();
  });
});
