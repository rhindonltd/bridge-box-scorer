import { NextResponse } from "next/server";
import { sql, type SQLWrapper } from "drizzle-orm";
import { getDb as getGameIndexDb } from "@/db/game-index";
import { getDb as getPlayersDb } from "@/db/players";
import { getDb as getSystemDb } from "@/db/system";
import { getVersionInfo } from "@/lib/version";
import { logger } from "@/lib/log";

/**
 * GET /healthz
 *
 * Liveness + readiness probe for the appliance watchdog. Returns 200 only when
 * the app can serve requests AND reach its always-open core databases
 * (game-index, players, system/settings). Returns 503 otherwise.
 *
 * The device watchdog polls this every ~2 minutes to detect the "process alive
 * but HTTP dead" case that PM2's crash-restart does not cover, so this must be
 * cheap and fast: a single `SELECT 1` per core DB, no per-game DBs probed.
 */

// Always run this on demand; never cache or statically render it.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Minimal shape of a drizzle sqlite db needed for a liveness probe. */
type Probeable = { get(query: SQLWrapper | string): unknown };

/** Run a trivial query to confirm the connection is live. */
function probe(db: Probeable): void {
  // better-sqlite3 is synchronous; `.get` executes immediately.
  db.get(sql`SELECT 1`);
}

/** The always-open databases the appliance cannot serve without. */
const CORE_DATABASES: { name: string; db: () => Probeable }[] = [
  { name: "game-index", db: getGameIndexDb },
  { name: "players", db: getPlayersDb },
  { name: "system", db: getSystemDb },
];

export async function GET() {
  const checks: Record<string, "ok" | "error"> = {};
  for (const { name, db } of CORE_DATABASES) {
    try {
      probe(db());
      checks[name] = "ok";
    } catch (err) {
      logger.error({ err, db: name }, "healthz probe failed");
      checks[name] = "error";
    }
  }
  const healthy = Object.values(checks).every((s) => s === "ok");

  return NextResponse.json(
    {
      status: healthy ? "ok" : "error",
      ...getVersionInfo(),
      checks,
    },
    {
      status: healthy ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
