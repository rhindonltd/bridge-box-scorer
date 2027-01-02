import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { ReactNode } from "react";
import { SocketEvents } from "@/socket/socket-events";
const socket = vi.hoisted(() => {
  const listeners = new Map<string, Set<() => void>>();
  return {
    listeners,
    on(event: string, fn: () => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
    },
    off(event: string, fn: () => void) {
      listeners.get(event)?.delete(fn);
    },
    fire(event: string) {
      for (const fn of [...(listeners.get(event) ?? [])]) fn();
    },
  };
});
vi.mock("@/lib/client/socket", () => ({ getSocket: () => socket }));
const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client/fetcher", () => ({ unwrapFetcher: () => read }));
import { useLobbyGames } from "./use-lobby-games";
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
/** The hook as a screen reads it (SWR re-renders only for fields read). */
function useLobby(key: string) {
  const { games, isLoading } = useLobbyGames(key);
  return { games, isLoading };
}
describe("useLobbyGames", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    socket.listeners.clear();
    read.mockResolvedValue([{ gameId: "g1" }]);
  });
  it("reads the list over HTTP, empty until it arrives", async () => {
    const { result } = renderHook(() => useLobby("/api/games/joinable"), {
      wrapper,
    });
    expect(result.current.games).toEqual([]);
    await waitFor(() =>
      expect(result.current.games).toEqual([{ gameId: "g1" }]),
    );
    expect(read).toHaveBeenCalledWith("/api/games/joinable");
  });
  it.each([
    ["the list of games changes", SocketEvents.GAMES_CHANGED],
    ["the socket reconnects", SocketEvents.CONNECT],
  ])("reads the list again when %s", async (_, event) => {
    const { result } = renderHook(() => useLobby("/api/games/joinable"), {
      wrapper,
    });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    read.mockResolvedValue([{ gameId: "g1" }, { gameId: "g2" }]);
    act(() => socket.fire(event));
    await waitFor(() => expect(result.current.games).toHaveLength(2));
  });
  it("ignores game-scoped notifications", async () => {
    renderHook(() => useLobby("/api/games/joinable"), { wrapper });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    expect(socket.listeners.get(SocketEvents.GAME_CHANGED)).toBeUndefined();
  });
  it("stops listening on unmount", async () => {
    const { unmount } = renderHook(() => useLobby("/api/games/joinable"), {
      wrapper,
    });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    unmount();
    expect(socket.listeners.get(SocketEvents.GAMES_CHANGED)?.size).toBe(0);
    expect(socket.listeners.get(SocketEvents.CONNECT)?.size).toBe(0);
  });
});
