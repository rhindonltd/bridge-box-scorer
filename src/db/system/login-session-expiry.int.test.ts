// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { eq } from "drizzle-orm";
import { createDbHarness, type DbHarness } from "@/db/test/db-int-harness";
import {
  ADMIN_IDLE_LIMIT_MS,
  DIRECTOR_IDLE_LIMIT_MS,
} from "@/model/session-policy";

/**
 * Login-session expiry against a real migrated system.db: admin tokens expire
 * after 12 hours idle, a use restarts the clock, and the purge removes only
 * the sessions that have outlived their role's limit.
 */
describe("login session expiry", () => {
  let harness: DbHarness;

  beforeEach(async () => {
    harness = createDbHarness("system");
    await harness.setup();
  });
  afterEach(() => {
    harness.teardown();
  });

  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

  /** Create a session, then backdate its stamps to `idleMs` ago. */
  async function seedSession(
    token: string,
    role: "ADMIN" | "DIRECTOR",
    gameId: string | null,
    idleMs: number,
  ) {
    const { createLoginSession } =
      await import("@/db/system/actions/create-login-session");
    const { loginSessions } = await import("@/db/system/schema");
    await createLoginSession({ token, gameId, role });
    const db = await (await import("@/db/system")).getDb();
    await db
      .update(loginSessions)
      .set({ createdAt: ago(idleMs), lastUsedAt: ago(idleMs) })
      .where(eq(loginSessions.token, token));
  }

  async function readSession(token: string) {
    const { loginSessions } = await import("@/db/system/schema");
    const db = await (await import("@/db/system")).getDb();
    const rows = await db
      .select()
      .from(loginSessions)
      .where(eq(loginSessions.token, token));
    return rows[0] ?? null;
  }

  it("stamps a new session as just used", async () => {
    const { createLoginSession } =
      await import("@/db/system/actions/create-login-session");
    await createLoginSession({ token: "t", gameId: "g1", role: "DIRECTOR" });
    const row = await readSession("t");
    expect(row?.lastUsedAt).toBeTruthy();
    expect(row?.lastUsedAt).toBe(row?.createdAt);
  });

  it("accepts a recent admin token and refuses one idle past 12 hours", async () => {
    const { validateAdminToken } =
      await import("@/db/system/queries/admin-key");
    await seedSession("fresh", "ADMIN", null, 60_000);
    await seedSession("stale", "ADMIN", null, ADMIN_IDLE_LIMIT_MS + 60_000);
    expect(await validateAdminToken("fresh")).toBe(true);
    expect(await validateAdminToken("stale")).toBe(false);
  });

  it("restarts the admin idle clock when the token is used", async () => {
    const { validateAdminToken } =
      await import("@/db/system/queries/admin-key");
    await seedSession("used", "ADMIN", null, ADMIN_IDLE_LIMIT_MS - 60_000);
    const before = (await readSession("used"))!.lastUsedAt!;
    expect(await validateAdminToken("used")).toBe(true);
    const after = (await readSession("used"))!.lastUsedAt!;
    expect(Date.parse(after)).toBeGreaterThan(Date.parse(before));
  });

  it("leaves a recently used session's stamp alone", async () => {
    const { validateAdminToken } =
      await import("@/db/system/queries/admin-key");
    await seedSession("recent", "ADMIN", null, 60_000);
    const before = (await readSession("recent"))!.lastUsedAt;
    expect(await validateAdminToken("recent")).toBe(true);
    expect((await readSession("recent"))!.lastUsedAt).toBe(before);
  });

  it("still accepts a valid admin token when recording the use fails", async () => {
    vi.doMock("@/db/system/actions/touch-login-session", () => ({
      touchLoginSession: () => {
        throw new Error("readonly");
      },
    }));
    const { validateAdminToken } =
      await import("@/db/system/queries/admin-key");
    await seedSession("used", "ADMIN", null, ADMIN_IDLE_LIMIT_MS - 60_000);
    expect(await validateAdminToken("used")).toBe(true);
    vi.doUnmock("@/db/system/actions/touch-login-session");
  });

  it("touchLoginSession records the time given", async () => {
    const { touchLoginSession } =
      await import("@/db/system/actions/touch-login-session");
    await seedSession("t", "DIRECTOR", "g1", 1000);
    touchLoginSession("t", new Date("2030-01-02T03:04:05.000Z"));
    expect((await readSession("t"))!.lastUsedAt).toBe(
      "2030-01-02T03:04:05.000Z",
    );
  });

  it("purges only sessions idle past their own role's limit", async () => {
    const { purgeExpiredLoginSessions } =
      await import("@/db/system/actions/purge-login-sessions");
    await seedSession("admin-old", "ADMIN", null, ADMIN_IDLE_LIMIT_MS + 60_000);
    await seedSession("admin-new", "ADMIN", null, 60_000);
    // Idle longer than the admin limit, but a director's limit is far longer.
    await seedSession("dir-idle-days", "DIRECTOR", "g1", 5 * 86_400_000);
    await seedSession(
      "dir-old",
      "DIRECTOR",
      "g2",
      DIRECTOR_IDLE_LIMIT_MS + 60_000,
    );

    expect(await purgeExpiredLoginSessions()).toBe(2);

    expect(await readSession("admin-old")).toBeNull();
    expect(await readSession("dir-old")).toBeNull();
    expect(await readSession("admin-new")).not.toBeNull();
    expect(await readSession("dir-idle-days")).not.toBeNull();
  });

  it("purges nothing when every session is current", async () => {
    const { purgeExpiredLoginSessions } =
      await import("@/db/system/actions/purge-login-sessions");
    await seedSession("a", "ADMIN", null, 1000);
    expect(await purgeExpiredLoginSessions()).toBe(0);
  });

  it("falls back to createdAt for a row with no lastUsedAt, and keeps a row with neither", async () => {
    const { purgeExpiredLoginSessions } =
      await import("@/db/system/actions/purge-login-sessions");
    const { loginSessions } = await import("@/db/system/schema");
    const db = await (await import("@/db/system")).getDb();
    await db.insert(loginSessions).values([
      {
        token: "old-created",
        role: "ADMIN",
        gameId: null,
        createdAt: ago(ADMIN_IDLE_LIMIT_MS + 60_000),
        lastUsedAt: null,
      },
      {
        token: "no-stamps",
        role: "ADMIN",
        gameId: null,
        createdAt: null,
        lastUsedAt: null,
      },
    ]);
    expect(await purgeExpiredLoginSessions()).toBe(1);
    expect(await readSession("old-created")).toBeNull();
    expect(await readSession("no-stamps")).not.toBeNull();
  });

  it("deletes a game's director sessions and nothing else", async () => {
    const { deleteDirectorSessionsForGame } =
      await import("@/db/system/actions/purge-login-sessions");
    await seedSession("dir-g1-a", "DIRECTOR", "g1", 1000);
    await seedSession("dir-g1-b", "DIRECTOR", "g1", 1000);
    await seedSession("dir-g2", "DIRECTOR", "g2", 1000);
    await seedSession("admin", "ADMIN", null, 1000);

    expect(await deleteDirectorSessionsForGame("g1")).toBe(2);

    expect(await readSession("dir-g1-a")).toBeNull();
    expect(await readSession("dir-g1-b")).toBeNull();
    expect(await readSession("dir-g2")).not.toBeNull();
    expect(await readSession("admin")).not.toBeNull();
  });
});
