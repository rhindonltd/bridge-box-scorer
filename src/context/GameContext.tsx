"use client";

import { createContext, useContext, ReactNode, useEffect } from "react";

import type { KeyedMutator } from "swr";
import type { BridgeGame } from "@/db/game-index/schema";
import { getSocket } from "@/lib/client/socket";
import { SocketEvents } from "@/socket/socket-events";
import { swrKeys } from "@/swr/swr-keys";
import { unwrapFetcher } from "@/lib/client/fetcher";
import { useLiveGameData } from "@/hooks/use-live-game-data";
import { ApiError } from "@/lib/client/api-request";

interface GameContextValue {
  game: BridgeGame | null;
  isLoading: boolean;
  mutateGame: KeyedMutator<BridgeGame | null>;
}
export const GameContext = createContext<GameContextValue | undefined>(
  undefined,
);
/**
 * Leave the game's room when the screen unmounts. Joining is
 * `useLiveGameData`'s: it joins on mount and on every reconnect, then reads
 * again.
 */
function useLeaveGameRoomOnUnmount(gameId: string): void {
  useEffect(
    () => () => {
      getSocket().emit(SocketEvents.LEAVE_GAME, { gameId });
    },
    [gameId],
  );
}
const readGame = unwrapFetcher<BridgeGame>("game");
const GAME_TOPICS = ["game"] as const;
/**
 * The game row, or null once the game has been deleted (the server answers
 * 404). Any other failure is thrown, so SWR keeps the game it has and tries
 * again.
 */
async function gameOrNull(url: string): Promise<BridgeGame | null> {
  try {
    return await readGame(url);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}
/**
 * The game's row, for every screen inside the game: starts from the snapshot
 * the server layout rendered, then follows the server. It asks again when the
 * game's setup changes (`game:changed`, topic `game`), and on every reconnect,
 * so a change or a deletion made while this device was offline still shows.
 * A deleted game reads as null, and `GameGate` shows the "not found" screen,
 * as the server layout does on a reload.
 */
export function GameProvider({
  children,
  initialGame,
}: {
  children: ReactNode;
  initialGame: BridgeGame;
}) {
  const gameId = initialGame.gameId;
  const { data: game, mutate } = useLiveGameData<BridgeGame | null>(
    gameId,
    swrKeys.game(gameId),
    gameOrNull,
    {
      topics: GAME_TOPICS,
      config: {
        fallbackData: initialGame,
        // The server layout has just read the game; the join on mount reads
        // it again once the room is joined.
        revalidateOnMount: false,
      },
    },
  );
  useLeaveGameRoomOnUnmount(gameId);
  return (
    <GameContext.Provider
      value={{
        game: game ?? null,
        // SWR reports loading while it reads again, even with the layout's
        // snapshot to show; a screen is loading only when it has no answer.
        isLoading: game === undefined,
        mutateGame: mutate,
      }}
    >
      {children}
    </GameContext.Provider>
  );
}
export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);

  if (!ctx) {
    throw new Error("useGame must be used within GameProvider");
  }

  return ctx;
}

export function useRequiredGame(): {
  game: BridgeGame;
  mutateGame: KeyedMutator<BridgeGame | null>;
} {
  const { game, isLoading, mutateGame } = useGame();

  if (isLoading || !game) {
    throw new Error("Game is not available");
  }

  return { game, mutateGame };
}
