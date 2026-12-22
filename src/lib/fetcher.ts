import { getDirectorToken } from "@/lib/director-token";

/** An API failure carrying the HTTP status, so callers can branch on it (e.g. 404). */
type FetchError = Error & { status: number };

/** Unwrap the `{ success, result }` envelope, or throw an error with the status. */
async function readResult<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const error = new Error(
      `Fetch failed: ${res.status} ${res.statusText}`,
    ) as FetchError;
    error.status = res.status;
    throw error;
  }
  const data = await res.json();
  return data.result;
}

export async function fetcher<T = unknown>(url: string): Promise<T> {
  return readResult<T>(await fetch(url));
}

/**
 * {@link fetcher} for director-only endpoints: sends this device's director
 * token for the game. Build it with the game's id, e.g.
 * `useSWR(key, directorFetcher<Roster>(gameId))`.
 */
export function directorFetcher<T = unknown>(
  gameId: string,
): (url: string) => Promise<T> {
  return async (url) =>
    readResult<T>(
      await fetch(url, {
        headers: { "x-director-token": getDirectorToken(gameId) ?? "" },
      }),
    );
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

/**
 * Variant of {@link fetcher} for endpoints that expose their read via POST
 * (e.g. actions with side effects like a WiFi scan). Unwraps the same
 * `{ result }` success envelope.
 */
export async function postFetcher<T = unknown>(url: string): Promise<T> {
  return readResult<T>(await fetch(url, { method: "POST" }));
}
