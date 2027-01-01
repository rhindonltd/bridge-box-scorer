import type { NextResponse } from "next/server";
import { validateDirectorToken } from "@/services/security/validate-director-token";
import { validatePlayerToken } from "@/services/security/validate-player-token";
import { failure } from "@/lib/api/failure";

/** Who is asking for a game's boards: its director, or the pair holding a seat. */
export type Participant = { role: "director" } | { role: "pair"; seat: string };

/**
 * The seat a request says it is playing from: the `seat` query parameter. It is
 * a name, not a secret. The pair's token (`x-player-token`) is what proves the
 * seat is theirs.
 */
function seatFromQuery(req: Request): string | null {
  return new URL(req.url).searchParams.get("seat");
}

/**
 * Who the request comes from, for routes that show a game's boards to the
 * people playing it: the game's director (`x-director-token`), or a pair seated
 * in it (`x-player-token` with its seat in the `seat` query parameter). A
 * director token wins if the request carries both. Anyone else gets null.
 */
export async function identifyParticipant(
  req: Request,
  gameId: string,
): Promise<Participant | null> {
  if (validateDirectorToken(req.headers.get("x-director-token"), gameId)) {
    return { role: "director" };
  }
  const seat = seatFromQuery(req);
  if (
    seat &&
    (await validatePlayerToken(gameId, seat, req.headers.get("x-player-token")))
  ) {
    return { role: "pair", seat };
  }
  return null;
}

/**
 * The 401 to send when the request is not from the game's director or a seated
 * pair, or null when the caller may go on.
 */
export async function refuseNonParticipant(
  req: Request,
  gameId: string,
): Promise<NextResponse | null> {
  return (await identifyParticipant(req, gameId))
    ? null
    : failure("Unauthorized", 401);
}
