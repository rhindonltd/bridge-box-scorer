import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { ReactNode } from "react";

/**
 * Real SWR (a fresh cache per test) and the real `useLiveGameData`; only the
 * socket and the HTTP read are faked, so a test can deliver the server's
 * notifications and choose what the server answers.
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
    emit: vi.fn(),
    joins: [] as unknown[],
  };
});
vi.mock("@/lib/client/socket", () => ({
  getSocket: () => socket,
  emitWithAck: async (event: string, payload: unknown) => {
    socket.joins.push([event, payload]);
  },
}));
const readGame = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client/fetcher", () => ({
  unwrapFetcher: () => readGame,
}));

import { GameProvider, useGame, useRequiredGame } from "./GameContext";
import { SocketEvents } from "@/socket/socket-events";
import { ApiError } from "@/lib/client/api-request";
import type { BridgeGame } from "@/db/game-index/schema";

const initialGame = { gameId: "g1", eventName: "Monday Pairs" } as BridgeGame;
const renamed = { ...initialGame, eventName: "Tuesday Pairs" };

function wrapper({ children }: { children: ReactNode }) {
  return (
    <SWRConfig
      value={{
        provider: () => new Map(),
        dedupingInterval: 0,
        revalidateOnFocus: false,
        shouldRetryOnError: false,
      }}
    >
      <GameProvider initialGame={initialGame}>{children}</GameProvider>
    </SWRConfig>
  );
}

/** The hook as a screen reads it (SWR re-renders only for fields read). */
function useGameAsScreen() {
  const { game, isLoading } = useGame();
  return { game, isLoading };
}

const changed = (topics: string[], gameId = "g1") =>
  act(() => socket.fire(SocketEvents.GAME_CHANGED, { gameId, topics }));

describe("GameContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    socket.listeners.clear();
    socket.joins.length = 0;
    socket.connected = true;
    readGame.mockResolvedValue(initialGame);
  });

  it("throws when useGame is used outside a provider", () => {
    expect(() => renderHook(() => useGame())).toThrow(
      /must be used within GameProvider/,
    );
  });

  it("starts from the server layout's snapshot, joins the room and reads again", async () => {
    readGame.mockResolvedValue(renamed);
    const { result } = renderHook(useGameAsScreen, { wrapper });
    expect(result.current.game).toEqual(initialGame);
    await waitFor(() => expect(result.current.game).toEqual(renamed));
    expect(socket.joins).toEqual([[SocketEvents.JOIN_GAME, { gameId: "g1" }]]);
    expect(readGame).toHaveBeenCalledWith("/api/games/g1");
  });

  it("reads the game again when its setup changes, and not for other topics or games", async () => {
    const { result } = renderHook(useGameAsScreen, { wrapper });
    await waitFor(() => expect(readGame).toHaveBeenCalledTimes(1));
    readGame.mockResolvedValue(renamed);
    changed(["results"]);
    changed(["game"], "other-game");
    await new Promise((r) => setTimeout(r, 250));
    expect(readGame).toHaveBeenCalledTimes(1);
    changed(["game"]);
    await waitFor(() => expect(result.current.game).toEqual(renamed));
    expect(readGame).toHaveBeenCalledTimes(2);
  });

  it("has no game once it is deleted (the read answers 404), rather than the starting snapshot", async () => {
    const { result } = renderHook(useGameAsScreen, { wrapper });
    await waitFor(() => expect(readGame).toHaveBeenCalledTimes(1));
    readGame.mockRejectedValue(new ApiError("Game not found", 404));
    changed(["game"]);
    await waitFor(() => expect(result.current.game).toBeNull());
  });

  it("keeps the game it has when a read fails for another reason", async () => {
    const { result } = renderHook(useGameAsScreen, { wrapper });
    await waitFor(() => expect(readGame).toHaveBeenCalledTimes(1));
    readGame.mockRejectedValue(new ApiError("Could not load", 500));
    changed(["game"]);
    await waitFor(() => expect(readGame).toHaveBeenCalledTimes(2));
    expect(result.current.game).toEqual(initialGame);
  });

  it("finds a deletion made while it was offline when it reconnects", async () => {
    const { result } = renderHook(useGameAsScreen, { wrapper });
    await waitFor(() => expect(readGame).toHaveBeenCalledTimes(1));
    readGame.mockRejectedValue(new ApiError("Game not found", 404));
    act(() => socket.fire(SocketEvents.CONNECT));
    await waitFor(() => expect(result.current.game).toBeNull());
    expect(socket.joins).toHaveLength(2);
  });

  it("leaves the game's room on unmount and stops listening", async () => {
    const { unmount } = renderHook(useGameAsScreen, { wrapper });
    await waitFor(() => expect(readGame).toHaveBeenCalledTimes(1));
    unmount();
    expect(socket.emit).toHaveBeenCalledWith(SocketEvents.LEAVE_GAME, {
      gameId: "g1",
    });
    expect(socket.listeners.get(SocketEvents.GAME_CHANGED)?.size ?? 0).toBe(0);
    expect(socket.listeners.get(SocketEvents.CONNECT)?.size ?? 0).toBe(0);
  });

  it("useRequiredGame returns the game while it is read again, and after", async () => {
    const { result } = renderHook(() => useRequiredGame(), { wrapper });
    expect(result.current.game).toEqual(initialGame);
    // The read on mount must not count as loading: the snapshot is on screen.
    await waitFor(() => expect(readGame).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.game).toEqual(initialGame);
  });

  it("useRequiredGame throws once the game is gone", async () => {
    readGame.mockRejectedValue(new ApiError("Game not found", 404));
    const { result } = renderHook(
      () => {
        try {
          return useRequiredGame();
        } catch (err) {
          return err as Error;
        }
      },
      { wrapper },
    );
    await waitFor(() =>
      expect(result.current).toEqual(new Error("Game is not available")),
    );
  });
});
