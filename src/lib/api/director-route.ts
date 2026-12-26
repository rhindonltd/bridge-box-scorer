import { NextResponse } from "next/server";
import { validateDirectorToken } from "@/services/security/validate-director-token";
import { parseJsonBody } from "@/lib/api/body";
import { finalisedGuard } from "@/lib/api/finalised-guard";
import {
  GameRouteContext,
  GameRouteOptions,
  withGameRoute,
} from "@/lib/api/game-route";
import { failure } from "@/lib/api/failure";

/**
 * {@link withGameRoute} for routes only the game's director may call. The
 * director token comes from the `x-director-token` header: the one source for
 * every method, so GET downloads (which can't carry a body) and DELETEs need no
 * body just to carry it.
 *
 * The body is parsed AFTER the director check (not by withGameRoute), so an
 * unauthorised request gets 401 even with a bad body.
 */
export function withDirectorRoute<TBody = undefined>(
  handler: (context: GameRouteContext<TBody>) => Promise<NextResponse>,
  options: GameRouteOptions<TBody> = {},
) {
  return withGameRoute<TBody>(async (context) => {
    const directorToken = context.req.headers.get("x-director-token");
    if (!validateDirectorToken(directorToken, context.gameId)) {
      return failure("Unauthorized", 401);
    }
    const parsed = await parseJsonBody(context.req, options);
    if (!parsed.ok) return parsed.response;
    return handler({ ...context, body: parsed.body });
  });
}

/**
 * {@link withDirectorRoute} for director routes that CHANGE a game. After the
 * director check it rejects the request with 409 when the game is finalised
 * (read-only until the director reopens it). Use it for edits and deletes; use
 * plain `withDirectorRoute` for finalise/reopen themselves, the export uploads
 * and other actions a finalised game must still allow.
 */
export function withDirectorEditRoute<TBody = undefined>(
  handler: (context: GameRouteContext<TBody>) => Promise<NextResponse>,
  options: GameRouteOptions<TBody> = {},
) {
  return withDirectorRoute<TBody>(async (context) => {
    const blocked = await finalisedGuard(context.gameId);
    if (blocked) return blocked;
    return handler(context);
  }, options);
}
