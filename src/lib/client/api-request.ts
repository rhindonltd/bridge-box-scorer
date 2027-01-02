import { getDirectorToken } from "@/lib/client/director-token";
import { getPlayerToken } from "@/lib/client/player-token";
import { clearAdminToken, getAdminToken } from "@/lib/client/admin-token";

/** A failed API call. `message` is safe to show to the user. */
export class ApiError extends Error {
  constructor(
    message: string,
    /** The HTTP status of the response, or 0 when the server was not reached. */
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Shown when the request never reached the Bridge Box. */
export const NETWORK_ERROR_MESSAGE = "Network error. Please try again.";

/** Shown when an admin call is refused because the admin session has ended. */
export const ADMIN_SESSION_EXPIRED_MESSAGE =
  "Session expired. Please re-enter the admin key.";

export interface ApiRequestOptions {
  /** Defaults to GET. */
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Sent as JSON. */
  body?: unknown;
  /** Send this device's director token for the given game. */
  asDirectorOf?: string;
  /**
   * Send the token of the seat this device holds in the given game (the
   * `x-player-token` header). Routes that take it also need the seat in the
   * request, as `?seat=`.
   */
  asPlayerOf?: string;
  /**
   * Send this device's admin token. A 401 then means the admin session has
   * ended: the stale token is cleared (so the settings screens ask for the
   * admin key again) and the error says so.
   */
  asAdmin?: boolean;
  /** Shown when the server's response carries no message of its own. */
  errorMessage: string;
}

function requestHeaders({
  body,
  asDirectorOf,
  asPlayerOf,
  asAdmin,
}: Pick<
  ApiRequestOptions,
  "body" | "asDirectorOf" | "asPlayerOf" | "asAdmin"
>) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (asDirectorOf !== undefined) {
    headers["x-director-token"] = getDirectorToken(asDirectorOf) ?? "";
  }
  if (asPlayerOf !== undefined) {
    headers["x-player-token"] = getPlayerToken(asPlayerOf)?.token ?? "";
  }
  if (asAdmin) headers["x-admin-token"] = getAdminToken() ?? "";
  return headers;
}

/** `fetch`, with a failure to reach the server turned into an ApiError. */
async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch {
    throw new ApiError(NETWORK_ERROR_MESSAGE, 0);
  }
}

/** The error for a refused call, clearing an ended admin session. */
function refusal(
  status: number,
  data: { error?: string } | null,
  {
    asAdmin,
    errorMessage,
  }: Pick<ApiRequestOptions, "asAdmin" | "errorMessage">,
): ApiError {
  if (asAdmin && status === 401) {
    clearAdminToken();
    return new ApiError(ADMIN_SESSION_EXPIRED_MESSAGE, status);
  }
  return new ApiError(data?.error ?? errorMessage, status);
}

/**
 * Calls one of the app's own JSON endpoints and returns its `result`.
 *
 * Every endpoint answers `{ success: true, result }` or
 * `{ success: false, error }` (see `lib/api/success.ts` and `failure.ts`).
 * A refusal throws an {@link ApiError} carrying the server's message (or
 * `errorMessage` when there is none), which callers show to the user. That
 * includes the few endpoints that refuse with HTTP 200 (the WiFi ones). A
 * request that never reaches the server throws one too, with
 * {@link NETWORK_ERROR_MESSAGE}.
 *
 * For calls that only need to know whether they worked, leave `T` as `void`.
 */
export async function apiRequest<T = void>(
  path: string,
  options: ApiRequestOptions,
): Promise<T> {
  const { method = "GET", body } = options;
  const res = await send(path, {
    method,
    headers: requestHeaders(options),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.success === false) {
    throw refusal(res.status, data, options);
  }
  return data?.result as T;
}

/** A file an endpoint returned, ready to save. */
export interface DownloadedFile {
  blob: Blob;
  /** From the response's Content-Disposition, else the fallback given. */
  filename: string;
}

/**
 * Fetches a file one of the app's endpoints produces (a PBN or USEBIO export).
 * A refusal arrives as the usual JSON error and throws an {@link ApiError},
 * as {@link apiRequest} does. Pass `asDirectorOf` for a director-only file.
 */
export async function apiDownload(
  path: string,
  {
    errorMessage,
    fallbackFilename,
    asDirectorOf,
  }: Pick<ApiRequestOptions, "errorMessage" | "asDirectorOf"> & {
    fallbackFilename: string;
  },
): Promise<DownloadedFile> {
  const res = await send(path, {
    method: "GET",
    headers: requestHeaders({ asDirectorOf }),
  });
  if (!res.ok) {
    throw refusal(res.status, await res.json().catch(() => null), {
      errorMessage,
    });
  }
  const filename =
    res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ??
    fallbackFilename;
  return { blob: await res.blob(), filename };
}

/** Hand a downloaded file to the browser to save. */
export function saveFile({ blob, filename }: DownloadedFile): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * What to tell the user about a failed call: an {@link ApiError}'s own message,
 * or a generic one for anything else (a fault in the calling screen, say).
 */
export function userMessage(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Something went wrong. Please try again.";
}
