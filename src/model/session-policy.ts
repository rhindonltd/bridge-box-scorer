/**
 * How long a login session stays valid.
 *
 * Sessions expire after sitting idle, not after a fixed time, and every use
 * restarts the clock:
 *
 * - A DIRECTOR session must outlast the session itself, the corrections made
 *   afterwards and the later results upload, and nobody knows how long that
 *   gap is. So it is generous, and a director who keeps using the game never
 *   loses access. One whose session lapses signs in again with the admin key
 *   ("Become Director"), so expiry never locks anyone out for good.
 * - An ADMIN session unlocks device settings (WiFi, reboot, credentials) and
 *   the admin key is quick to retype, so it is short.
 *
 * Pure: no I/O. The database reads and writes live in `@/db/system`.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** A director session idle for longer than this has expired. */
export const DIRECTOR_IDLE_LIMIT_MS = 60 * DAY_MS;

/** An admin session idle for longer than this has expired. */
export const ADMIN_IDLE_LIMIT_MS = 12 * HOUR_MS;

/**
 * How stale `lastUsedAt` may get before a use writes a fresh one. Director
 * checks run on every director action, so they must not each cost a database
 * write. Five minutes is far below either limit.
 */
export const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

/** The fields of a login session the policy reads. */
export interface SessionTimes {
  role: string;
  createdAt?: string | null;
  lastUsedAt?: string | null;
}

/** The idle limit for a role: admin sessions are short, everything else long. */
export function idleLimitMs(role: string): number {
  return role === "ADMIN" ? ADMIN_IDLE_LIMIT_MS : DIRECTOR_IDLE_LIMIT_MS;
}

/** When the session was last active, or null if no timestamp was recorded. */
function lastActiveAt(session: SessionTimes): number | null {
  const stamp = session.lastUsedAt ?? session.createdAt;
  return stamp ? Date.parse(stamp) : null;
}

/**
 * Whether the session has sat idle past its role's limit. A session with no
 * timestamp at all counts as current (it is stamped on first use); one with an
 * unreadable timestamp counts as expired, so a bad value can never keep it alive.
 */
export function isSessionExpired(
  session: SessionTimes,
  now: number = Date.now(),
): boolean {
  const active = lastActiveAt(session);
  if (active === null) return false;
  return !(now - active <= idleLimitMs(session.role));
}

/** Whether a use of this session should record a fresh `lastUsedAt`. */
export function needsTouch(
  session: SessionTimes,
  now: number = Date.now(),
): boolean {
  if (!session.lastUsedAt) return true;
  return !(now - Date.parse(session.lastUsedAt) < TOUCH_INTERVAL_MS);
}

/**
 * The ISO timestamps before which a session is expired, per role. Used by the
 * purge to delete expired rows in one statement.
 */
export function expiryCutoffs(now: number = Date.now()): {
  director: string;
  admin: string;
} {
  return {
    director: new Date(now - DIRECTOR_IDLE_LIMIT_MS).toISOString(),
    admin: new Date(now - ADMIN_IDLE_LIMIT_MS).toISOString(),
  };
}
