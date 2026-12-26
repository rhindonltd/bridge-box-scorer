import { eq } from "drizzle-orm";
import { loginSessions } from "@/db/system/schema";
import { getDb } from "@/db/system";

/**
 * The login session for a token, or null. Synchronous: director checks run in
 * Socket.IO middleware, which must call `next()` without awaiting.
 */
export function findLoginSession(token: string) {
  const result = getDb()
    .select()
    .from(loginSessions)
    .where(eq(loginSessions.token, token))
    .get();
  return result ?? null;
}
