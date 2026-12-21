import { NextResponse } from "next/server";

/**
 * The error response every API route returns: `{ success: false, error }` with
 * an HTTP status, the counterpart of {@link success}. `error` is shown to the
 * user, so it must be safe to display. `extra` adds fields a caller needs
 * beyond the message (for example the `problems` that blocked a start).
 *
 * The status defaults to 400 (the caller sent something wrong). Use 401/404/409
 * and so on where they fit. Never put internal detail in `error`: unexpected
 * failures are logged and answered with a generic 500 by the route wrappers.
 */
export function failure(
  error: string,
  status = 400,
  extra: Record<string, unknown> = {},
) {
  return NextResponse.json({ success: false, error, ...extra }, { status });
}
