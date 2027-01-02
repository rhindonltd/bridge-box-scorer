"use client";

import type { PairScorecard } from "@/model/scorecard";
import { useLiveGameData } from "@/hooks/use-live-game-data";
import { apiRequest } from "@/lib/client/api-request";
import { swrKeys } from "@/swr/swr-keys";

/**
 * This seat's live personal Scorecard: `GET .../scorecard/[seat]`, sent with
 * the seat's own token and asked again whenever the game's results change (see
 * `useLiveGameData`).
 *
 * `loading` is true until the first answer arrives; after that `card` is the
 * scorecard, or null when there is none (not a pairs game, not started, or the
 * server refused).
 */
export function useScorecard(
  gameId: string,
  seat: string,
): { card: PairScorecard | null; loading: boolean } {
  const { data, isLoading } = useLiveGameData<PairScorecard>(
    gameId,
    swrKeys.scorecard(gameId, seat),
    (url) =>
      apiRequest<PairScorecard>(url, {
        asPlayerOf: gameId,
        errorMessage: "Couldn't load your scorecard. Please try again.",
      }),
  );
  return { card: data ?? null, loading: isLoading };
}
