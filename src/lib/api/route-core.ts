import { NextResponse } from "next/server";
import type { Logger } from "pino";
import {
  requestLogger,
  resolveCorrelationId,
  withCorrelationHeader,
} from "@/lib/api/correlation";
import { failure } from "@/lib/api/failure";

/**
 * What every route wrapper (`withBasicRoute`, `withAdminRoute`,
 * `withGameRoute`) does around its own checks:
 *
 * - reads or mints the request's `x-correlation-id`, binds it to a logger for
 *   `run`, and echoes it on every response;
 * - turns anything `run` throws into a logged 500 that says nothing about the
 *   cause, so a failure never leaks a stack trace to a device.
 *
 * `kind` names the wrapper in the error log ("Unhandled error in game
 * route"); `logContext` adds fields known by then, such as the game id.
 */
export async function runRoute(
  req: Request & { nextUrl?: { pathname: string } },
  kind: "basic" | "admin" | "game",
  run: (log: Logger) => Promise<NextResponse>,
  logContext: () => Record<string, unknown> = () => ({}),
): Promise<NextResponse> {
  const correlationId = resolveCorrelationId(req);
  const log = requestLogger(correlationId);
  try {
    return withCorrelationHeader(await run(log), correlationId);
  } catch (error) {
    log.error(
      {
        err: error,
        method: req.method,
        path: req.nextUrl?.pathname,
        ...logContext(),
      },
      `Unhandled error in ${kind} route`,
    );
    return withCorrelationHeader(
      failure("Internal server error", 500),
      correlationId,
    );
  }
}
