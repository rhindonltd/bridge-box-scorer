import { eq } from "drizzle-orm";
import { loginSessions } from "@/db/system/schema";
import { getDb } from "@/db/system";

/**
 * Records that a session was just used, restarting its idle clock.
 *
 * Synchronous, like `findLoginSession`: director checks run in Socket.IO
 * middleware, which cannot await.
 */
export function touchLoginSession(token: string, now: Date = new Date()): void {
  getDb()
    .update(loginSessions)
    .set({ lastUsedAt: now.toISOString() })
    .where(eq(loginSessions.token, token))
    .run();
}
