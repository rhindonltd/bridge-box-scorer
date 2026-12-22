import "server-only";
import { and, eq, lt, or, sql } from "drizzle-orm";
import { loginSessions } from "@/db/system/schema";
import { getDb } from "@/db/system";
import { expiryCutoffs } from "@/model/session-policy";

/**
 * Deletes every session that has been idle past its role's limit (see
 * `session-policy`). Expired sessions are already refused when checked; this
 * only stops dead rows piling up. Returns how many were deleted.
 */
export async function purgeExpiredLoginSessions(
  now: number = Date.now(),
): Promise<number> {
  const db = await getDb();
  const cutoff = expiryCutoffs(now);
  // A row with neither timestamp is never deleted: it has no age to judge.
  const lastActive = sql`coalesce(${loginSessions.lastUsedAt}, ${loginSessions.createdAt})`;
  return db
    .delete(loginSessions)
    .where(
      or(
        and(eq(loginSessions.role, "ADMIN"), lt(lastActive, cutoff.admin)),
        and(
          eq(loginSessions.role, "DIRECTOR"),
          lt(lastActive, cutoff.director),
        ),
      ),
    )
    .run().changes;
}

/**
 * Deletes every director session for a game, so tokens for a deleted game
 * cannot linger. Returns how many were deleted.
 */
export async function deleteDirectorSessionsForGame(
  gameId: string,
): Promise<number> {
  const db = await getDb();
  return db
    .delete(loginSessions)
    .where(
      and(eq(loginSessions.gameId, gameId), eq(loginSessions.role, "DIRECTOR")),
    )
    .run().changes;
}
