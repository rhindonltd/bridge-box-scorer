import { NextResponse } from "next/server";
import { logger } from "@/lib/log";
import { failure } from "@/lib/api/failure";

/**
 * A user-facing error in a request: something the caller got wrong (bad input,
 * a violated precondition), as opposed to an internal failure. Routes map it to
 * a 400 with its message; anything else is treated as a 500.
 */
export class ClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClientError";
  }
}

/**
 * Map a thrown error to a route response:
 * - {@link ClientError} → 400 with the (safe, user-facing) message.
 * - anything else → 500 "Internal server error", logged with `context`.
 */
export function respondToActionError(
  err: unknown,
  context: string,
): NextResponse {
  if (err instanceof ClientError) {
    return failure(err.message);
  }

  logger.error({ err, context }, "Unhandled action error");
  return failure("Internal server error", 500);
}
