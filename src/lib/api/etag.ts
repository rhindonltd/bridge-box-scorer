import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { successPayload } from "@/lib/api/success";

/**
 * {@link success}, with an ETag, for the results reads devices ask for again
 * and again (leaderboard, scorecard, traveller, round results, hands).
 *
 * The ETag is a hash of the exact bytes of the body, so it names this
 * representation and nothing else: two requests get the same ETag only when
 * they would get the same body. It is not derived from the data revision,
 * which starts again when the server restarts and could then name different
 * data.
 *
 * A request whose `If-None-Match` names it gets `304 Not Modified` and no body.
 * Routes call this only once the caller has been let in, so a refused request
 * never learns whether its ETag matched. `Cache-Control: private, no-cache`
 * makes a browser check each time, and `Vary` keeps answers for different
 * credentials apart.
 */
export function successWithETag<T>(req: Request, result: T): NextResponse {
  const body = JSON.stringify(successPayload(result));
  const etag = `"${createHash("sha256").update(body).digest("base64url")}"`;
  const headers = {
    ETag: etag,
    "Cache-Control": "private, no-cache",
    Vary: "x-director-token, x-player-token",
  };
  if (matchesETag(req.headers.get("if-none-match"), etag)) {
    return new NextResponse(null, { status: 304, headers });
  }
  return new NextResponse(body, {
    status: 200,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

/**
 * Whether an `If-None-Match` header names `etag`: `*`, or a comma-separated
 * list of entity tags compared weakly (a `W/` prefix is ignored), as HTTP
 * defines for `If-None-Match`.
 */
function matchesETag(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header
    .split(",")
    .map((tag) => tag.trim().replace(/^W\//, ""))
    .some((tag) => tag === "*" || tag === etag);
}
