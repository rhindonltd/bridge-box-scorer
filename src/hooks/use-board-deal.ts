import useSWR from "swr";
import type { Deal } from "@/model/common";
import { swrKeys } from "@/swr/swr-keys";
import { apiRequest, ApiError } from "@/lib/client/api-request";
import { getPlayerToken } from "@/lib/client/player-token";

const LOAD_FAILED = "Couldn't load this board's hands. Please try again.";

/** The director, or the seat this device holds, asks for the board's hands. */
function fetchDeal(gameId: string) {
  return (url: string) =>
    apiRequest<{ deal: Deal | null }>(url, {
      asDirectorOf: gameId,
      asPlayerOf: gameId,
      errorMessage: LOAD_FAILED,
    });
}

/** A refusal is an answer (the hands are not for this device yet), not a fault. */
function isRefusal(error: unknown): boolean {
  return (
    error instanceof ApiError && (error.status === 401 || error.status === 403)
  );
}

/**
 * A board's hands for this device, from `GET .../boards/[n]/deal`: the director
 * sees any board's, a pair sees a board's once it has played it.
 *
 * - `loading` is true until the first answer (hands, none, or a refusal) has
 *   arrived. A screen that starts from the hands when it first renders must
 *   wait for it.
 * - `deal` is the four hands, or null when none have been entered or this
 *   device may not see them.
 * - `withheld` is true when the server refused (the pair has not played the
 *   board yet). A refusal is not retried.
 * - `revalidate()` asks again, for when the board's results change: hands are
 *   entered, or the pair finishes the board.
 */
export function useBoardDeal(gameId: string, boardNumber: number) {
  const seat = getPlayerToken(gameId)?.startingPosition ?? null;
  const { data, error, isLoading, mutate } = useSWR(
    swrKeys.boardDeal(gameId, boardNumber, seat),
    fetchDeal(gameId),
    {
      shouldRetryOnError: (err) => !isRefusal(err),
    },
  );
  return {
    loading: isLoading,
    deal: data?.deal ?? null,
    withheld: isRefusal(error),
    revalidate: () => void mutate(),
  };
}
