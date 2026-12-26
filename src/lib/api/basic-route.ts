import { NextRequest, NextResponse } from "next/server";
import type { Logger } from "pino";
import { parseJsonBody, type BodyOptions } from "@/lib/api/body";
import { runRoute } from "@/lib/api/route-core";

export type BasicRouteContext<TParams = unknown, TBody = undefined> = {
  req: NextRequest;
  /**
   * Resolved dynamic route params for dynamic segments (e.g.
   * `[gameId]/[seat]`). `undefined` for static routes. Next.js 16
   * hands params as a Promise on the route's second argument; the wrapper
   * awaits it so handlers receive a plain object.
   */
  params: TParams;
  /** The parsed request body when the route declared a `bodySchema`. */
  body: TBody;
  /**
   * Request-scoped logger bound to this request's correlation id. Use it for
   * any logging inside the handler so lines correlate with the wrapper's
   * error log and the `x-correlation-id` response header.
   */
  log: Logger;
};

/**
 * Route wrapper for endpoints that don't require a game or admin context.
 * See {@link runRoute} for the correlation id and the 500 safety net.
 *
 * Works for both static and dynamic routes: Next.js passes `{ params }` as the
 * second argument for dynamic segments, which the wrapper awaits and forwards
 * on `context.params`. Static-route handlers can ignore it.
 *
 * Pass `bodySchema` to have the JSON body validated before the handler runs
 * (400 when it is missing, malformed or fails the schema).
 */
export function withBasicRoute<TParams = unknown, TBody = undefined>(
  handler: (
    context: BasicRouteContext<TParams, TBody>,
  ) => Promise<NextResponse>,
  options: BodyOptions<TBody> = {},
) {
  return (req: NextRequest, routeArg?: { params: Promise<TParams> }) =>
    runRoute(req, "basic", async (log) => {
      const params = (await routeArg?.params) as TParams;
      const parsed = await parseJsonBody(req, options);
      if (!parsed.ok) return parsed.response;
      return handler({ req, params, body: parsed.body, log });
    });
}
