import { NextResponse } from "next/server";
import { withoutNationalIds } from "@/lib/privacy/strip-national-ids";

/**
 * The `{ success: true, result }` reply every route sends. Players' EBU
 * numbers are removed from `result` (see `withoutNationalIds`); the one route
 * that must return one, player search, passes `keepNationalIds`, since the
 * number is the one the player just typed.
 */
export function success<T>(
  result: T,
  { keepNationalIds = false }: { keepNationalIds?: boolean } = {},
) {
  return NextResponse.json({
    success: true,
    result: keepNationalIds ? result : withoutNationalIds(result),
  });
}
