import type { Config } from "drizzle-kit";

/**
 * Per-game SQLite databases are created dynamically (one file per gameId) and
 * migrated at creation time via the drizzle migrator against
 * `./drizzle/games` (see src/db/game/actions/create-game-db.ts). This config is
 * only used by drizzle-kit to generate migration SQL from the schema; the
 */
export default {
  schema: "./src/db/game/schema.ts",
  out: "./drizzle/games",
  dialect: "sqlite",
} satisfies Config;
