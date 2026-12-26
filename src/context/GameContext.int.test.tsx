import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { ReactNode } from "react";

// Real SWR (unlike GameContext.test.tsx); only the socket is faked, so the
// test can deliver the server's events. The socket sync writes to SWR's
// default cache, as in the app, so each test uses its own game id.
const handlers = new Map<string, (payload: unknown) => void>();
vi.mock("@/lib/client/socket", () => ({
  getSocket: () => ({
    on: (event: string, fn: (payload: unknown) => void) =>
      handlers.set(event, fn),
    off: vi.fn(),
    emit: vi.fn(),
  }),
}));

import { GameProvider, useGame } from "./GameContext";
import { SocketEvents } from "@/socket/socket-events";
import type { BridgeGame } from "@/db/game-index/schema";

function gameNamed(gameId: string): BridgeGame {
  return { gameId, eventName: "Monday Pairs" } as BridgeGame;
}

function renderGame(initialGame: BridgeGame) {
  return renderHook(() => useGame(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <GameProvider initialGame={initialGame}>{children}</GameProvider>
    ),
  });
}

describe("GameContext with real SWR", () => {
  it("starts from the server's snapshot", () => {
    const game = gameNamed("g1");
    expect(renderGame(game).result.current.game).toEqual(game);
  });

  it("shows a pushed update", () => {
    const game = gameNamed("g2");
    const { result } = renderGame(game);
    const renamed = { ...game, eventName: "Tuesday Pairs" };
    act(() => handlers.get(SocketEvents.GAME_UPDATED)!({ game: renamed }));
    expect(result.current.game).toEqual(renamed);
  });

  it("has no game once it is deleted, rather than the starting snapshot", () => {
    const { result } = renderGame(gameNamed("g3"));
    act(() => handlers.get(SocketEvents.GAME_DELETED)!({ gameId: "g3" }));
    expect(result.current.game).toBeNull();
  });
});
