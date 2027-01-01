"use client";

import { fetcher } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";
import { useLiveGameData } from "@/hooks/use-live-game-data";
const TOPICS = ["game"] as const;

/**
 * Whether a game is in progress (has been started).
 *
 * A game is "started" once its boards have been dealt out for play. Before that
 * the director is still setting the game up. We derive this from the game's
 * boards: an empty board list means the game has not been started yet. Read
 * again when the game's setup changes (`game:changed`, topic `game`) and on
 * reconnect.
 */
export function useGameStarted(gameId: string) {
  const { data, isLoading, error } = useLiveGameData<{ boards: number[] }>(
    gameId,
    swrKeys.boards(gameId),
    fetcher,
    { topics: TOPICS },
  );

  return {
    started: (data?.boards?.length ?? 0) > 0,
    isLoading,
    error,
  };
}
