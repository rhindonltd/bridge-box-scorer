import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { ReactNode } from "react";
import { SocketEvents } from "@/socket/socket-events";

/**
 * A stand-in for the Socket.IO client: listeners can be counted and fired, and
 * `game:join` is acknowledged (or not) as a test chooses.
 */
const socket = vi.hoisted(() => {
  const listeners = new Map<string, Set<(payload?: unknown) => void>>();
  return {
    connected: true,
    listeners,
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
    count(event: string) {
      return listeners.get(event)?.size ?? 0;
    },
    joins: [] as unknown[],
    join: vi.fn<() => Promise<void>>(),
  };
});
vi.mock("@/lib/client/socket", () => ({
  getSocket: () => socket,
  emitWithAck: (event: string, payload: unknown) => {
    if (event !== "game:join") throw new Error(`unexpected ${event}`);
    socket.joins.push(payload);
    return socket.join();
  },
}));

import { COALESCE_MS, concerns, useLiveGameData } from "./use-live-game-data";

/**
 * The hook as a component uses it. SWR re-renders only for the fields read
 * during render (it tracks them through getters), so read them here, not from
 * `result.current` afterwards, or the test never sees an update.
 */
function useLive(...args: Parameters<typeof useLiveGameData>) {
  const { data, error, isLoading } = useLiveGameData(...args);
  return { data, error, isLoading };
}

/** A fresh SWR cache per test, and no deduping so every ask really asks. */
const wrapper = ({ children }: { children: ReactNode }) => (
  <SWRConfig
    value={{
      provider: () => new Map(),
      dedupingInterval: 0,
      revalidateOnFocus: false,
    }}
  >
    {children}
  </SWRConfig>
);

/** A fetcher whose answers the test hands out, one call at a time. */
function scriptedFetcher() {
  const calls: { url: string; answer: (v: unknown) => void }[] = [];
  const fetcher = vi.fn(
    (url: string) =>
      new Promise<unknown>((resolve) => calls.push({ url, answer: resolve })),
  );
  return { fetcher, calls };
}

const changed = (gameId = "g1", topics = ["results"], sections?: string[]) =>
  act(() =>
    socket.fire(
      SocketEvents.GAME_CHANGED,
      sections ? { gameId, topics, sections } : { gameId, topics },
    ),
  );

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("useLiveGameData", () => {
  beforeEach(() => {
    socket.listeners.clear();
    socket.joins.length = 0;
    socket.connected = true;
    socket.join.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());

  it("reads the key over HTTP, joins the game room, then asks again", async () => {
    const fetcher = vi.fn(async () => ({ value: 1 }));
    const { result } = renderHook(() => useLive("g1", "/api/x", fetcher), {
      wrapper,
    });

    await waitFor(() => expect(result.current.data).toEqual({ value: 1 }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(socket.joins).toEqual([{ gameId: "g1" }]);
    expect(fetcher).toHaveBeenCalledWith("/api/x");
  });

  it("asks again, once, a moment after the game's results change", async () => {
    const fetcher = vi.fn(async () => ({ value: fetcher.mock.calls.length }));
    const { result } = renderHook(() => useLive("g1", "/api/x", fetcher), {
      wrapper,
    });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));

    changed();
    // Not at once: the notification opens a short window.
    expect(fetcher).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(result.current.data).toEqual({ value: 3 }));
  });

  it("answers several notifications close together with one request", async () => {
    const fetcher = vi.fn(async () => ({}));
    renderHook(() => useLive("g1", "/api/x", fetcher), { wrapper });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));

    for (let i = 0; i < 10; i++) changed();
    await wait(COALESCE_MS * 3);

    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("does not extend the window: a steady stream still gets answered", async () => {
    const fetcher = vi.fn(async () => ({}));
    renderHook(() => useLive("g1", "/api/x", fetcher), { wrapper });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));

    // A notification every third of the window, for three windows.
    for (let i = 0; i < 9; i++) {
      changed();
      await wait(COALESCE_MS / 3);
    }
    await wait(COALESCE_MS * 2);

    // A debounce would have asked once at the end; this asks about once per
    // window.
    expect(fetcher.mock.calls.length - 2).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ["another game", () => changed("other-game")],
    ["another topic", () => changed("g1", ["something-else"])],
    [
      "a malformed payload",
      () => act(() => socket.fire(SocketEvents.GAME_CHANGED)),
    ],
  ])("ignores a notification about %s", async (_, notify) => {
    const fetcher = vi.fn(async () => ({}));
    renderHook(() => useLive("g1", "/api/x", fetcher), { wrapper });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));

    notify();
    await wait(COALESCE_MS * 3);

    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("shows what HTTP answers, never what the notification carries", async () => {
    const fetcher = vi.fn(async () => ({ standings: "from the server" }));
    const { result } = renderHook(() => useLive("g1", "/api/x", fetcher), {
      wrapper,
    });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));

    act(() =>
      socket.fire(SocketEvents.GAME_CHANGED, {
        gameId: "g1",
        topics: ["results"],
        standings: "from the notification",
      }),
    );
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));

    await waitFor(() =>
      expect(result.current.data).toEqual({ standings: "from the server" }),
    );
    expect(JSON.stringify(result.current.data)).not.toContain("notification");
  });

  it("ends on the newest state when a notification arrives while a request is in flight", async () => {
    const { fetcher, calls } = scriptedFetcher();
    const { result } = renderHook(() => useLive("g1", "/api/x", fetcher), {
      wrapper,
    });
    await waitFor(() => expect(calls.length).toBe(1));
    act(() => calls[0].answer({ version: "first" }));
    await waitFor(() => expect(calls.length).toBe(2));

    // The ask after joining is in flight (it read the old state) when a
    // change is announced; a second ask starts and reads the new state.
    changed();
    await waitFor(() => expect(calls.length).toBe(3));
    act(() => calls[2].answer({ version: "newest" }));
    await waitFor(() =>
      expect(result.current.data).toEqual({ version: "newest" }),
    );
    // The older request answers last, with the old state: it is ignored.
    act(() => calls[1].answer({ version: "stale" }));
    await wait(20);

    expect(result.current.data).toEqual({ version: "newest" });
  });

  it("rejoins the game room and asks again on every reconnect", async () => {
    const fetcher = vi.fn(async () => ({}));
    renderHook(() => useLive("g1", "/api/x", fetcher), { wrapper });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));

    act(() => socket.fire(SocketEvents.CONNECT));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    act(() => socket.fire(SocketEvents.CONNECT));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));

    expect(socket.joins).toEqual([
      { gameId: "g1" },
      { gameId: "g1" },
      { gameId: "g1" },
    ]);
  });

  it("asks again only after the server has confirmed the join", async () => {
    let confirm!: () => void;
    socket.join.mockReturnValue(new Promise<void>((r) => (confirm = r)));
    const fetcher = vi.fn(async () => ({}));
    renderHook(() => useLive("g1", "/api/x", fetcher), { wrapper });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    await wait(20);
    expect(fetcher).toHaveBeenCalledTimes(1);

    act(() => confirm());

    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  });

  it("still asks again when the join is refused or times out", async () => {
    socket.join.mockRejectedValue(new Error("Timeout waiting for game:join"));
    const fetcher = vi.fn(async () => ({}));
    renderHook(() => useLive("g1", "/api/x", fetcher), { wrapper });

    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  });

  it("waits for the connection before joining when the socket is not connected yet", async () => {
    socket.connected = false;
    const fetcher = vi.fn(async () => ({}));
    renderHook(() => useLive("g1", "/api/x", fetcher), { wrapper });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    expect(socket.joins).toEqual([]);

    act(() => socket.fire(SocketEvents.CONNECT));

    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(socket.joins).toEqual([{ gameId: "g1" }]);
  });

  it("removes its listeners and its pending request on unmount", async () => {
    const fetcher = vi.fn(async () => ({}));
    const { unmount } = renderHook(() => useLive("g1", "/api/x", fetcher), {
      wrapper,
    });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(socket.count(SocketEvents.GAME_CHANGED)).toBe(1);
    expect(socket.count(SocketEvents.CONNECT)).toBe(1);

    changed();
    unmount();
    await wait(COALESCE_MS * 3);

    expect(socket.count(SocketEvents.GAME_CHANGED)).toBe(0);
    expect(socket.count(SocketEvents.CONNECT)).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("does not ask after unmount when the join is confirmed late", async () => {
    let confirm!: () => void;
    socket.join.mockReturnValue(new Promise<void>((r) => (confirm = r)));
    const fetcher = vi.fn(async () => ({}));
    const { unmount } = renderHook(() => useLive("g1", "/api/x", fetcher), {
      wrapper,
    });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));

    unmount();
    confirm();
    await wait(20);

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("moves its listeners to the new key when the key changes", async () => {
    const fetcher = vi.fn(async (url: string) => ({ url }));
    const { result, rerender } = renderHook(
      ({ k }) => useLive("g1", k, fetcher),
      { wrapper, initialProps: { k: "/api/board/1" } },
    );
    await waitFor(() =>
      expect(result.current.data).toEqual({ url: "/api/board/1" }),
    );

    rerender({ k: "/api/board/2" });
    await waitFor(() =>
      expect(result.current.data).toEqual({ url: "/api/board/2" }),
    );
    expect(socket.count(SocketEvents.GAME_CHANGED)).toBe(1);

    const before = fetcher.mock.calls.filter(
      ([u]) => u === "/api/board/1",
    ).length;
    changed();
    await waitFor(() =>
      expect(fetcher.mock.calls.at(-1)?.[0]).toBe("/api/board/2"),
    );
    await wait(COALESCE_MS * 2);
    expect(
      fetcher.mock.calls.filter(([u]) => u === "/api/board/1").length,
    ).toBe(before);
  });

  it("fetches nothing and listens for nothing with a null key", async () => {
    const fetcher = vi.fn(async () => ({}));
    renderHook(() => useLive("g1", null, fetcher), { wrapper });
    await wait(20);

    expect(fetcher).not.toHaveBeenCalled();
    expect(socket.count(SocketEvents.GAME_CHANGED)).toBe(0);
    expect(socket.joins).toEqual([]);
  });

  it("passes SWR options through", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("refused");
    });
    const { result } = renderHook(
      () =>
        useLive("g1", "/api/x", fetcher, {
          config: { shouldRetryOnError: false },
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    const calls = fetcher.mock.calls.length;
    await wait(50);
    expect(fetcher.mock.calls.length).toBe(calls);
  });
  it("asks again for any of its topics, and for no other", async () => {
    const fetcher = vi.fn(async () => ({}));
    renderHook(
      () =>
        useLive("g1", "/api/x", fetcher, { topics: ["game", "participants"] }),
      { wrapper },
    );
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    changed("g1", ["results"]);
    await wait(COALESCE_MS * 3);
    expect(fetcher).toHaveBeenCalledTimes(2);
    changed("g1", ["participants"]);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    changed("g1", ["results", "game"]);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
  });
  it("for one section's data, asks again for its section or the whole game, and not for another section", async () => {
    const fetcher = vi.fn(async () => ({}));
    renderHook(() => useLive("g1", "/api/x", fetcher, { section: "B" }), {
      wrapper,
    });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    changed("g1", ["results"], ["A"]);
    await wait(COALESCE_MS * 3);
    expect(fetcher).toHaveBeenCalledTimes(2);
    changed("g1", ["results"], ["A", "B"]);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    changed("g1", ["results"]);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
  });
  it("for the whole game's data, asks again whichever sections a notification names", async () => {
    const fetcher = vi.fn(async () => ({}));
    renderHook(() => useLive("g1", "/api/x", fetcher), { wrapper });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    changed("g1", ["results"], ["A"]);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
  });
  it("keeps its listener when a caller passes the same topics in a new array", async () => {
    const fetcher = vi.fn(async () => ({}));
    const { rerender } = renderHook(
      () => useLive("g1", "/api/x", fetcher, { topics: ["game"] }),
      { wrapper },
    );
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    rerender();
    rerender();
    await wait(20);
    // A re-subscription would have rejoined and asked again.
    expect(socket.joins).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(socket.count(SocketEvents.GAME_CHANGED)).toBe(1);
  });
});

describe("concerns", () => {
  const base = { gameId: "g1", topics: ["results"] } as const;
  it.each([
    ["its game and topic, no sections", base, undefined, true],
    ["another game", { ...base, gameId: "g2" }, undefined, false],
    ["another topic", { ...base, topics: ["game"] }, undefined, false],
    ["no payload", undefined, undefined, false],
    [
      "a whole-game screen, sections named",
      { ...base, sections: ["A"] },
      undefined,
      true,
    ],
    ["its section named", { ...base, sections: ["A", "B"] }, "B", true],
    ["only other sections named", { ...base, sections: ["A"] }, "B", false],
    ["a section screen, no sections named", base, "B", true],
    [
      "a malformed seat, sections named",
      { ...base, sections: ["A"] },
      null,
      false,
    ],
    ["a malformed seat, no sections named", base, null, true],
  ] as const)("%s", (_, payload, section, expected) => {
    expect(
      concerns(payload as never, "g1", ["results"], section as never),
    ).toBe(expected);
  });
});
