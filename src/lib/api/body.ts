import { NextResponse } from "next/server";
import type { z } from "zod";

/** What a route's `bodySchema` option accepts. */
export type BodyOptions<TBody> = {
  /**
   * When provided, the wrapper parses the JSON request body against this
   * schema and responds 400 on failure, so the handler never sees a bad body
   * and routes don't repeat the parse-and-reject block. A body that is missing
   * or not valid JSON counts as invalid. The parsed value is passed to the
   * handler as `context.body`.
   */
  bodySchema?: z.ZodType<TBody>;
  /** The 400 message for a rejected body. Defaults to "Invalid request". */
  invalidBodyMessage?: string;
};

export type ParsedBody<TBody> =
  { ok: true; body: TBody } | { ok: false; response: NextResponse };

/**
 * Reads and validates a request's JSON body. A body that cannot be parsed is
 * a client error (400), never a server error.
 */
export async function parseJsonBody<TBody>(
  req: Request,
  { bodySchema, invalidBodyMessage = "Invalid request" }: BodyOptions<TBody>,
): Promise<ParsedBody<TBody>> {
  if (!bodySchema) return { ok: true, body: undefined as TBody };
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (parsed.success) return { ok: true, body: parsed.data };
  return {
    ok: false,
    response: NextResponse.json(
      { success: false, error: invalidBodyMessage },
      { status: 400 },
    ),
  };
}
