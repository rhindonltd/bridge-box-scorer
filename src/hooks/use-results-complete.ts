"use client";

import { directorFetcher } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";
import { useLiveGameData } from "@/hooks/use-live-game-data";
const TOPICS = ["game", "results"] as const;
import type { ResultsSummary } from "@/db/games/queries/get-results-summary";

/**
 * Whether every playable board in a game has a final result recorded.
 *
 * Derived from the results-summary endpoint, which counts playable boards
 * (excluding sit-outs) and how many are finalized. `allResultsIn` is the signal
 * used to enable USEBIO export. Read again when the game's setup or its
 * results change (`game:changed`, topics `game` and `results`) and on
 * reconnect, so the export unlocks as the last result comes in. Director-only:
 * the request carries this device's director token.
 */
export function useResultsComplete(gameId: string) {
  const { data, isLoading, error } = useLiveGameData<ResultsSummary>(
    gameId,
    swrKeys.resultsSummary(gameId),
    directorFetcher(gameId),
    { topics: TOPICS },
  );

  return {
    allResultsIn: data?.allResultsIn ?? false,
    isLoading,
    error,
  };
}
