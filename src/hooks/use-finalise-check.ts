"use client";
import { useCallback } from "react";
import { directorFetcher } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";
import { useLiveGameData } from "@/hooks/use-live-game-data";
import type { FinaliseCheckResult } from "@/model/finalise-validator";

const TOPICS = ["game", "results"] as const;
/**
 * Fetches whether the game can currently be finalised (every result is in) and
 * keeps it live: read again when the game's setup or its results change
 * (`game:changed`, topics `game` and `results`) and on reconnect.
 * Director-only: the request carries this device's director token.
 */
export function useFinaliseCheck(gameId: string) {
  const { data, isLoading, error, mutate } =
    useLiveGameData<FinaliseCheckResult>(
      gameId,
      swrKeys.finaliseCheck(gameId),
      directorFetcher(gameId),
      { topics: TOPICS },
    );
  const revalidate = useCallback(() => {
    void mutate();
  }, [mutate]);

  return {
    canFinalise: data?.canFinalise ?? false,
    problems: data?.problems ?? [],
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
