import type { SWRConfiguration } from "swr";

/** A fetch failure carrying the HTTP status (see `lib/fetcher.ts`). */
/** A failed read: an `ApiError` from the fetcher carries the HTTP status. */
type FetchError = Error & { status?: number };

/**
 * Whether a play-state fetch failed because the seat has no assignment yet.
 *
 * Before the director starts the game there are no assignment rows for the
 * seat, so the play-state route answers 404. That is the expected "seated,
 * waiting for the game to start" state, not a failure.
 */
export function isAwaitingAssignment(error: unknown): boolean {
  return (error as FetchError | undefined)?.status === 404;
}

/**
 * SWR options for every read of `swrKeys.playState`. A 404 (no assignment yet,
 * see {@link isAwaitingAssignment}) is not retried: the `GAME_UPDATED`
 * broadcast at the start revalidates the key instead.
 */
export const PLAY_STATE_SWR_OPTIONS: SWRConfiguration = {
  shouldRetryOnError: (error: FetchError) => !isAwaitingAssignment(error),
};
