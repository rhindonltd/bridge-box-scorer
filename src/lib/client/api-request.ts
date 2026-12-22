import { getDirectorToken } from "@/lib/director-token";

/** A failed API call. `message` is the server's own message, safe to show. */
export class ApiError extends Error {
  constructor(
    message: string,
    /** The HTTP status of the response. */
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiRequestOptions {
  /** Defaults to GET. */
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Sent as JSON. */
  body?: unknown;
  /** Send this device's director token for the given game. */
  asDirectorOf?: string;
  /** Shown when the server's response carries no message of its own. */
  errorMessage: string;
}

/**
 * Calls one of the app's own JSON endpoints and returns its `result`.
 *
 * Every endpoint answers `{ success: true, result }` or
 * `{ success: false, error }` (see `lib/api/success.ts` and `failure.ts`). On a
 * non-2xx response this throws an {@link ApiError} carrying the server's message
 * (or `errorMessage` when there is none), which callers show to the user.
 *
 * For calls that only need to know whether they worked, leave `T` as `void`.
 */
export async function apiRequest<T = void>(
  path: string,
  { method = "GET", body, asDirectorOf, errorMessage }: ApiRequestOptions,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (asDirectorOf !== undefined) {
    headers["x-director-token"] = getDirectorToken(asDirectorOf) ?? "";
  }
  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? errorMessage, res.status);
  return data?.result as T;
}
