import type { Deal } from "@/model/common";
import { swrKeys } from "@/swr/swr-keys";
import { ApiError } from "@/lib/client/api-request";
import { participantFetcher, playerSeat } from "@/lib/client/fetcher";
import { useLiveGameData } from "@/hooks/use-live-game-data";

/** A refusal is an answer (the hands are not for this device yet), not a fault. */
function isRefusal(error: unknown): boolean {
  return (
    error instanceof ApiError && (error.status === 401 || error.status === 403)
  );
}

/**
 * A board's hands for this device, from `GET .../boards/[n]/deal`: the director
 * sees any board's, a pair sees a board's once it has played it. Asked again
 * whenever the game's results change (hands entered, or the pair finishes the
 * board), like every results read (see `useLiveGameData`).
 *
 * - `loading` is true until the first answer (hands, none, or a refusal) has
 *   arrived. A screen that starts from the hands when it first renders must
 *   wait for it.
 * - `deal` is the four hands, or null when none have been entered or this
 *   device may not see them.
 * - `withheld` is true when the server refused (the pair has not played the
 *   board yet). A refusal is not retried.
 */
export function useBoardDeal(gameId: string, boardNumber: number) {
  const { data, error, isLoading } = useLiveGameData<{ deal: Deal | null }>(
    gameId,
    swrKeys.boardDeal(gameId, boardNumber, playerSeat(gameId)),
    participantFetcher(gameId),
    { config: { shouldRetryOnError: (err) => !isRefusal(err) } },
  );
  return {
    loading: isLoading,
    deal: data?.deal ?? null,
    withheld: isRefusal(error),
  };
}
