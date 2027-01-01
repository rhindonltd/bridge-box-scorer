"use client";
import { fetcher } from "@/lib/client/fetcher";
import type { Pair } from "@/model/participants";
import { swrKeys } from "@/swr/swr-keys";
import { useLiveGameData } from "@/hooks/use-live-game-data";
/** Unwrap the `{ pairs }` envelope the participants endpoint returns. */
async function pairsFetcher(url: string): Promise<Pair[]> {
  const response: { pairs: Pair[] } = await fetcher(url);
  return response.pairs;
}
const TOPICS = ["participants"] as const;
/**
 * The pairs seated in a game, read over HTTP and kept current: asked again
 * when the seating changes (`game:changed`, topic `participants`: a pair
 * seated, leaving, evicted, withdrawn, handed over or substituted) and on
 * every reconnect. Every screen that lists the seated pairs shares this one
 * cache entry.
 */
export function usePairs(gameId: string) {
  return useLiveGameData<Pair[]>(gameId, swrKeys.pairs(gameId), pairsFetcher, {
    topics: TOPICS,
  });
}
