import { findLoginSession } from "@/db/system/queries/find-login-session";
import { touchLoginSession } from "@/db/system/actions/touch-login-session";
import { isSessionExpired, needsTouch } from "@/model/session-policy";
import { logger } from "@/lib/log";

/**
 * Validates a director token for a specific game.
 *
 * Director-only socket events and HTTP routes carry a director token. This
 * function verifies the token exists in the DB, is a DIRECTOR
 * session, and is bound to exactly this gameId.
 *
 * Director sessions are always created with a concrete gameId (game creation
 * and share-code claim both pass one), so the token must match this game
 * exactly. We intentionally do NOT treat a null-gameId session as a
 * "global director" — that would let one token control every game, which no
 * legitimate flow issues.
 *
 * A session idle for longer than the director limit has expired (see
 * `model/session-policy`); each valid use restarts the idle clock. Expired
 * directors sign in again with the admin key.
 *
 * Returns true if the token is a valid, unexpired DIRECTOR session for the
 * given game.
 */
export function validateDirectorToken(
  directorToken: string | undefined | null,
  gameId: string,
): boolean {
  if (!directorToken) return false;

  try {
    const session = findLoginSession(directorToken);
    if (!session) return false;
    if (session.role !== "DIRECTOR") return false;
    // Token must be bound to exactly this game.
    if (session.gameId !== gameId) return false;
    if (isSessionExpired(session)) return false;
    if (needsTouch(session)) refreshSession(directorToken);
    return true;
  } catch (err) {
    // Refuse access rather than guess, but record why: a database fault looks
    // exactly like a bad token to the director otherwise.
    logger.error({ err, gameId }, "Director token validation failed");
    return false;
  }
}

/**
 * Restarts a session's idle clock. Best effort: failing to record the use must
 * not lock out a director whose token is valid.
 */
function refreshSession(token: string): void {
  try {
    touchLoginSession(token);
  } catch (err) {
    logger.warn({ err }, "Could not refresh director session");
  }
}
