import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { ReactNode } from "react";
const socket = vi.hoisted(() => {
  const listeners = new Map<string, Set<(payload?: unknown) => void>>();
  return {
    connected: true,
    on(event: string, fn: (payload?: unknown) => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
    },
    off(event: string, fn: (payload?: unknown) => void) {
      listeners.get(event)?.delete(fn);
    },
    fire(event: string, payload?: unknown) {
      for (const fn of [...(listeners.get(event) ?? [])]) fn(payload);
    },
  };
});
vi.mock("@/lib/client/socket", () => ({
  getSocket: () => socket,
  emitWithAck: async () => undefined,
}));

import { useBoardDeal } from "./use-board-deal";
import { setPlayerToken } from "@/lib/client/player-token";
import { setDirectorToken } from "@/lib/client/director-token";

const DEAL = { N: ["SA"], E: ["HA"], S: ["DA"], W: ["CA"] };

function respond(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response;
}

/** A fresh SWR cache per test, and no deduping so a re-ask really asks. */
const wrapper = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
    {children}
  </SWRConfig>
);

describe("useBoardDeal", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    localStorage.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks as a pair, naming its seat, and returns the hands", async () => {
    setPlayerToken("g1", { startingPosition: "A2EW", token: "secret" });
    vi.mocked(fetch).mockResolvedValue(
      respond(200, { success: true, result: { deal: DEAL } }),
    );

    const { result } = renderHook(() => useBoardDeal("g1", 7), { wrapper });

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.deal).toEqual(DEAL));
    expect(result.current.loading).toBe(false);
    expect(result.current.withheld).toBe(false);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/games/g1/boards/7/deal?seat=A2EW");
    expect((init as RequestInit).headers).toMatchObject({
      "x-player-token": "secret",
    });
  });

  it("asks as the director with no seat when the device holds none", async () => {
    setDirectorToken("g1", "director-secret");
    vi.mocked(fetch).mockResolvedValue(
      respond(200, { success: true, result: { deal: DEAL } }),
    );

    const { result } = renderHook(() => useBoardDeal("g1", 7), { wrapper });

    await waitFor(() => expect(result.current.deal).toEqual(DEAL));
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/games/g1/boards/7/deal");
    expect((init as RequestInit).headers).toMatchObject({
      "x-director-token": "director-secret",
    });
  });

  it("returns no hands, and not withheld, when none have been entered", async () => {
    vi.mocked(fetch).mockResolvedValue(
      respond(200, { success: true, result: { deal: null } }),
    );

    const { result } = renderHook(() => useBoardDeal("g1", 7), { wrapper });

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await waitFor(() => expect(result.current.deal).toBeNull());
    expect(result.current.withheld).toBe(false);
  });

  it.each([
    [403, "the pair has not played the board"],
    [401, "the device has no standing in the game"],
  ])(
    "reports the hands withheld on a %i, and does not retry",
    async (status) => {
      vi.mocked(fetch).mockResolvedValue(
        respond(status, { success: false, error: "no" }),
      );

      const { result } = renderHook(() => useBoardDeal("g1", 7), { wrapper });

      await waitFor(() => expect(result.current.withheld).toBe(true));
      expect(result.current.deal).toBeNull();
      // Once on mount and once after joining the game room; SWR's error retry
      // would add more a few seconds later. Nothing more is asked.
      await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
      await new Promise((r) => setTimeout(r, 100));
      expect(fetch).toHaveBeenCalledTimes(2);
    },
  );

  it("does not call a fault a refusal", async () => {
    vi.mocked(fetch).mockResolvedValue(
      respond(500, { success: false, error: "boom" }),
    );

    const { result } = renderHook(() => useBoardDeal("g1", 7), { wrapper });

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.withheld).toBe(false);
    expect(result.current.deal).toBeNull();
  });

  it("asks again when the game's results change, and shows the hands once they are allowed", async () => {
    setPlayerToken("g1", { startingPosition: "A2EW", token: "secret" });
    let allowed = false;
    vi.mocked(fetch).mockImplementation(async () =>
      allowed
        ? respond(200, { success: true, result: { deal: DEAL } })
        : respond(403, { success: false, error: "no" }),
    );

    const { result } = renderHook(() => useBoardDeal("g1", 7), { wrapper });
    await waitFor(() => expect(result.current.withheld).toBe(true));

    // The pair finishes the board: the server says the results changed.
    allowed = true;
    act(() =>
      socket.fire("game:changed", { gameId: "g1", topics: ["results"] }),
    );

    await waitFor(() => expect(result.current.deal).toEqual(DEAL));
    expect(result.current.withheld).toBe(false);
  });
});
