"use client";

import { useCallback } from "react";
import { directorFetcher } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";
import { useLiveGameData } from "@/hooks/use-live-game-data";
import type { StartValidationResult } from "@/modules/seating";

const TOPICS = ["game", "participants"] as const;
/**
 * Fetches whether the game can currently be started (movement + seating are
 * valid) and keeps it live: read again when the game's setup or its seating
 * changes (`game:changed`, topics `game` and `participants`) and on reconnect.
 * Director-only: the request carries this device's director token.
 */
export function useStartCheck(gameId: string) {
  const { data, isLoading, error, mutate } =
    useLiveGameData<StartValidationResult>(
      gameId,
      swrKeys.startCheck(gameId),
      directorFetcher(gameId),
      { topics: TOPICS },
    );
  const revalidate = useCallback(() => {
    void mutate();
  }, [mutate]);

  return {
    canStart: data?.canStart ?? false,
    problems: data?.problems ?? [],
    sitOutSeat: data?.sitOutSeat ?? null,
    isLoading,
    error,
    /**
     * The check has no answer to show because it failed. A failed re-check
     * keeps the last answer (SWR holds it), so this is false then.
     */
    failed: data === undefined && error !== undefined,
    /** Ask the server again (e.g. after the check failed). */
    recheck: revalidate,
  };
}
