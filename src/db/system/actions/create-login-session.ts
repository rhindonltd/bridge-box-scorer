import "server-only";
import { LoginSession, loginSessions } from "@/db/system/schema";
import { getDb } from "@/db/system";

export async function createLoginSession(
  data: Omit<LoginSession, "createdAt" | "lastUsedAt">,
) {
  const db = await getDb();
  const now = new Date().toISOString();
  await db
    .insert(loginSessions)
    .values({ ...data, createdAt: now, lastUsedAt: now });
}
