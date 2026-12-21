import { NextRequest, NextResponse } from "next/server";
import type { Logger } from "pino";
import { validateAdminToken } from "@/db/system/queries/admin-key";
import { parseJsonBody, type BodyOptions } from "@/lib/api/body";
import {
  resolveCorrelationId,
  requestLogger,
  withCorrelationHeader,
} from "@/lib/api/correlation";

export type AdminRouteContext<TBody = undefined> = {
  req: NextRequest;
  /** The parsed request body when the route declared a `bodySchema`. */
  body: TBody;
  /** Request-scoped logger bound to this request's correlation id. */
  log: Logger;
};

/**
 * Wrapper for device/admin API routes. Requires a valid admin session token in
 * the `x-admin-token` header (minted by the admin-key verify endpoint). The
 * admin key itself is never sent on these calls — only the session token.
 * Pass `bodySchema` to have the JSON body validated (400 on failure) once the
 * caller is authorised.
 *
 * Correlation: reads or mints an `x-correlation-id`, binds it to `ctx.log`, and
 * echoes it on every response.
 */
export function withAdminRoute<TBody = undefined>(
  handler: (context: AdminRouteContext<TBody>) => Promise<NextResponse>,
  options: BodyOptions<TBody> = {},
) {
  return async (req: NextRequest) => {
    const correlationId = resolveCorrelationId(req);
    const log = requestLogger(correlationId);
    try {
      const token = req.headers.get("x-admin-token");

      if (!(await validateAdminToken(token))) {
        return withCorrelationHeader(
          NextResponse.json(
            { success: false, error: "Unauthorized" },
            { status: 401 },
          ),
          correlationId,
        );
      }

      // Parsed after the auth check, so an unauthorised request gets 401 even
      // with a bad body.
      const parsed = await parseJsonBody(req, options);
      if (!parsed.ok) {
        return withCorrelationHeader(parsed.response, correlationId);
      }
      const res = await handler({ req, body: parsed.body, log });
      return withCorrelationHeader(res, correlationId);
    } catch (error) {
      log.error(
        { err: error, method: req.method, path: req.nextUrl?.pathname },
        "Unhandled error in admin route",
      );

      return withCorrelationHeader(
        NextResponse.json(
          { success: false, error: "Internal server error" },
          { status: 500 },
        ),
        correlationId,
      );
    }
  };
}
