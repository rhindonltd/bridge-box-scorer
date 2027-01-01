import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
const live = vi.hoisted(() => vi.fn(() => ({ data: undefined })));
vi.mock("@/hooks/use-live-game-data", () => ({ useLiveGameData: live }));
vi.mock("@/lib/client/fetcher", () => ({ fetcher: vi.fn() }));
import { fetcher } from "@/lib/client/fetcher";
import { usePairs } from "./use-pairs";
describe("usePairs", () => {
  it("reads the game's pairs, again whenever the seating changes", () => {
    renderHook(() => usePairs("g1"));
    expect(live).toHaveBeenCalledWith(
      "g1",
      "/api/games/g1/participants",
      expect.any(Function),
      { topics: ["participants"] },
    );
  });
  it("unwraps the { pairs } envelope, so every screen sharing the key sees a list", async () => {
    renderHook(() => usePairs("g1"));
    const read = (live.mock.calls[0] as unknown[])[2] as (
      url: string,
    ) => Promise<unknown>;
    const list = [{ initialSeat: "A1NS" }];
    vi.mocked(fetcher).mockResolvedValueOnce({ pairs: list });
    await expect(read("/api/games/g1/participants")).resolves.toBe(list);
  });
});
