import { NextRequest, NextResponse } from "next/server";
import type { Logger } from "pino";
import { validateAdminToken } from "@/db/system/queries/admin-key";
import { parseJsonBody, type BodyOptions } from "@/lib/api/body";
import { failure } from "@/lib/api/failure";
import { runRoute } from "@/lib/api/route-core";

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
 * caller is authorised. See {@link runRoute} for the correlation id and the
 * 500 safety net.
 */
export function withAdminRoute<TBody = undefined>(
  handler: (context: AdminRouteContext<TBody>) => Promise<NextResponse>,
  options: BodyOptions<TBody> = {},
) {
  return (req: NextRequest) =>
    runRoute(req, "admin", async (log) => {
      if (!validateAdminToken(req.headers.get("x-admin-token"))) {
        return failure("Unauthorized", 401);
      }
      // Parsed after the auth check, so an unauthorised request gets 401 even
      // with a bad body.
      const parsed = await parseJsonBody(req, options);
      if (!parsed.ok) return parsed.response;
      return handler({ req, body: parsed.body, log });
    });
}
