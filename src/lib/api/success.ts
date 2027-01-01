import { NextResponse } from "next/server";
import { withoutNationalIds } from "@/lib/privacy/strip-national-ids";

/**
 * The `{ success: true, result }` body every route sends. Players' EBU numbers
 * are removed from `result` (see `withoutNationalIds`); the one route that must
 * return one, player search, passes `keepNationalIds`, since the number is the
 * one the player just typed.
 */
export function successPayload<T>(
  result: T,
  { keepNationalIds = false }: { keepNationalIds?: boolean } = {},
) {
  return {
    success: true as const,
    result: keepNationalIds ? result : withoutNationalIds(result),
  };
}

/** A 200 reply with {@link successPayload} as its JSON body. */
export function success<T>(
  result: T,
  options: { keepNationalIds?: boolean } = {},
) {
  return NextResponse.json(successPayload(result, options));
}
