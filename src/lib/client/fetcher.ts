import { apiRequest } from "@/lib/client/api-request";
import { getPlayerToken } from "@/lib/client/player-token";

/**
 * The message for a failed read whose response says nothing of its own (the
 * server's message is used when it gives one).
 */
const LOAD_FAILED = "Couldn't load this from the Bridge Box. Please try again.";

/**
 * SWR fetcher for the app's own JSON endpoints: reads the `{ success, result }`
 * envelope through {@link apiRequest}, so a read fails the same way every
 * other call does. A refusal throws an `ApiError` carrying the server's
 * message and HTTP `status` (callers branch on it, e.g. 404); a request that
 * never reaches the server throws one with status 0.
 */
export function fetcher<T = unknown>(url: string): Promise<T> {
  return apiRequest<T>(url, { errorMessage: LOAD_FAILED });
}

/**
 * {@link fetcher} for director-only endpoints: sends this device's director
 * token for the game. Build it with the game's id, e.g.
 * `useSWR(key, directorFetcher<Roster>(gameId))`.
 */
export function directorFetcher<T = unknown>(
  gameId: string,
): (url: string) => Promise<T> {
  return (url) =>
    apiRequest<T>(url, { asDirectorOf: gameId, errorMessage: LOAD_FAILED });
}

/**
 * {@link fetcher} for the reads a game's director or a seated pair may make
 * (a traveller, round results, a board's hands): sends this device's director
 * token and its seat's player token for the game, whichever it holds. Routes
 * that take the player token also need the seat, as `?seat=` in the key (see
 * {@link playerSeat}).
 */
export function participantFetcher<T = unknown>(
  gameId: string,
): (url: string) => Promise<T> {
  return (url) =>
    apiRequest<T>(url, {
      asDirectorOf: gameId,
      asPlayerOf: gameId,
      errorMessage: LOAD_FAILED,
    });
}

/** The seat this device holds in the game, or null (a director, a display). */
export function playerSeat(gameId: string): string | null {
  return getPlayerToken(gameId)?.startingPosition ?? null;
}

/**
 * Build a {@link fetcher} that unwraps a single named field from the result
 * envelope, e.g. `unwrapFetcher<BridgeGame>("game")` reads `result.game`. Lets
 * SWR callers whose endpoint wraps its payload under one key (`{ game }`,
 * `{ games }`, …) skip the boilerplate inline unwrap fetcher. Pass `baseFetcher`
 * (e.g. a {@link directorFetcher}) to change how the request is made.
 */
export function unwrapFetcher<T>(
  key: string,
  baseFetcher: (url: string) => Promise<unknown> = fetcher,
): (url: string) => Promise<T> {
  return async (url) => {
    const result = (await baseFetcher(url)) as Record<string, T>;
    return result[key];
  };
}
