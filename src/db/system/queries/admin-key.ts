import "server-only";

import { getDb } from "@/db/system";
import { loginSessions, settings } from "@/db/system/schema";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { findSetting } from "@/db/system/queries/settings";
import { touchLoginSession } from "@/db/system/actions/touch-login-session";
import { isSessionExpired, needsTouch } from "@/model/session-policy";
import { logger } from "@/lib/log";

const ADMIN_KEY_HASH = "admin_key_hash";
/**
 * bcrypt work factor for the admin key. 10 rounds keeps a sign-in quick on the
 * box's small processor while still making each guess slow to brute-force.
 */
const BCRYPT_ROUNDS = 10;

/** Whether an admin key has been set (factory-seeded or updated). */
export async function adminKeyExists(): Promise<boolean> {
  return (await findSetting(ADMIN_KEY_HASH)) !== null;
}

/** Stores the admin key as a bcrypt hash, replacing any existing value. */
export async function setAdminKey(key: string): Promise<void> {
  const hash = await bcrypt.hash(key, BCRYPT_ROUNDS);

  const db = await getDb();
  await db
    .insert(settings)
    .values({
      settingKey: ADMIN_KEY_HASH,
      settingValue: hash,
    })
    .onConflictDoUpdate({
      target: settings.settingKey,
      set: { settingValue: hash },
    });
}

/** Verifies a candidate admin key against the stored hash. */
export async function verifyAdminKey(key: string): Promise<boolean> {
  const hash = await findSetting(ADMIN_KEY_HASH);
  if (!hash) return false;

  return bcrypt.compare(key, hash);
}

/**
 * Validates that a token corresponds to an active, unexpired ADMIN login
 * session. A session idle past the admin limit (see `model/session-policy`) is
 * refused; each valid use restarts the idle clock.
 */
export async function validateAdminToken(
  token: string | undefined | null,
): Promise<boolean> {
  if (!token) return false;
  const db = await getDb();
  const rows = await db
    .select()
    .from(loginSessions)
    .where(eq(loginSessions.token, token))
    .limit(1);
  const session = rows[0];
  if (session?.role !== "ADMIN") return false;
  if (isSessionExpired(session)) return false;
  if (needsTouch(session)) {
    // Best effort: failing to record the use must not sign the admin out.
    try {
      touchLoginSession(token);
    } catch (err) {
      logger.warn({ err }, "Could not refresh admin session");
    }
  }
  return true;
}
