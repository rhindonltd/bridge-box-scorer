/**
 * A real game-index row for a test's game.
 *
 * Services read a game's type, scoring and settings from the game-index
 * database (`findGameById`) and everything else from the game's own database.
 * Tests that build a game's database by hand call {@link indexGame} with the
 * same id, so the service reads a real row through its real query.
 *
 * The game-index database lives in `DATABASE_URL`, which `vitest.data-dirs.ts`
 * points at a fresh directory for each test file. It is migrated on first use.
 */
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getDb } from "@/db/game-index";
import { games, type NewBridgeGame } from "@/db/game-index/schema";

/** A game-index row's settings (everything but its id). */
export type GameFields = Partial<Omit<NewBridgeGame, "gameId">>;

/** Add the game-index row for `gameId`, with `fields` over plain defaults. */
export async function indexGame(
  gameId: string,
  fields: GameFields = {},
): Promise<void> {
  const db = getDb();
  migrate(db, { migrationsFolder: "./drizzle/game-index" });
  const row = {
    eventName: "Test event",
    gameType: "PAIRS" as const,
    sectionName: "",
    eventDate: "2026-01-05",
    tables: 4,
    ...fields,
  };
  // A test that rebuilds its game's database indexes it again: keep one row.
  await db
    .insert(games)
    .values({ gameId, ...row })
    .onConflictDoUpdate({ target: games.gameId, set: row });
}

/** Change settings on a game's row, as the director's settings screen does. */
export async function updateIndexedGame(
  gameId: string,
  fields: GameFields,
): Promise<void> {
  await getDb().update(games).set(fields).where(eq(games.gameId, gameId));
}
