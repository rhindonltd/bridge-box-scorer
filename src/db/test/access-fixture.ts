/**
 * Real databases for the access tests (`src/app/api/route-access.int.test.ts`
 * and `src/socket/socket-access.int.test.ts`): a migrated system database with
 * director and admin sessions (live and expired), a game-index database, and
 * two migrated game databases, one with a seated pair on each side of table 1.
 *
 * Call {@link setUpAccessDatabases} in `beforeAll` (it points `DATABASE_URL`
 * and `DATABASE_GAMES_URL` at fresh temp directories and resets the module
 * registry, so import the code under test afterwards) and the returned
 * `cleanUp` in `afterAll`.
 */
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { vi } from "vitest";

export const GAME = "game-access";
export const OTHER_GAME = "game-other";

/** Login sessions seeded into the system database. */
export const TOKENS = {
  director: "tok-director-this-game",
  otherDirector: "tok-director-other-game",
  expiredDirector: "tok-director-expired",
  admin: "tok-admin",
  expiredAdmin: "tok-admin-expired",
};

/** The seats seated in {@link GAME}, with their player tokens. */
export const SEATS = {
  ns: { seat: "A1NS", token: "player-a1ns" },
  ew: { seat: "A1EW", token: "player-a1ew" },
};

const DAY_MS = 24 * 60 * 60 * 1000;

async function migrate(dbFile: string, migrationsFolder: string) {
  const Database = (await import("better-sqlite3")).default;
  const { drizzle } = await import("drizzle-orm/better-sqlite3");
  const { migrate: run } = await import("drizzle-orm/better-sqlite3/migrator");
  const sqlite = new Database(dbFile);
  run(drizzle(sqlite), { migrationsFolder });
  return sqlite;
}

export async function setUpAccessDatabases(): Promise<{ cleanUp: () => void }> {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "bbs-access-data-"));
  const gamesDir = fs.mkdtempSync(path.join(os.tmpdir(), "bbs-access-games-"));
  process.env.DATABASE_URL = dataDir;
  process.env.DATABASE_GAMES_URL = gamesDir;
  vi.resetModules();

  const now = new Date().toISOString();
  const longAgo = new Date(Date.now() - 365 * DAY_MS).toISOString();
  const system = await migrate(
    path.join(dataDir, "system.db"),
    "./drizzle/system",
  );
  const insert = system.prepare(
    "INSERT INTO loginsessions (token, gameId, role, created_at, last_used_at) VALUES (?, ?, ?, ?, ?)",
  );
  insert.run(TOKENS.director, GAME, "DIRECTOR", now, now);
  insert.run(TOKENS.otherDirector, OTHER_GAME, "DIRECTOR", now, now);
  insert.run(TOKENS.expiredDirector, GAME, "DIRECTOR", longAgo, longAgo);
  insert.run(TOKENS.admin, null, "ADMIN", now, now);
  insert.run(TOKENS.expiredAdmin, null, "ADMIN", longAgo, longAgo);
  system.close();

  (
    await migrate(path.join(dataDir, "game-index.db"), "./drizzle/game-index")
  ).close();
  for (const id of [GAME, OTHER_GAME]) {
    (await migrate(path.join(gamesDir, `${id}.db`), "./drizzle/games")).close();
  }

  const { createPlayer } = await import("@/db/games/actions/create-player");
  const { createParticipant } =
    await import("@/db/games/actions/create-participant");
  for (const { seat, token } of Object.values(SEATS)) {
    const p1 = await createPlayer(GAME, { firstName: "Ann", lastName: seat });
    const p2 = await createPlayer(GAME, { firstName: "Bob", lastName: seat });
    await createParticipant(GAME, {
      type: "PAIR",
      initialSeat: seat,
      player1: p1.id,
      player2: p2.id,
      secretKey: token,
    } as never);
  }

  return {
    cleanUp() {
      for (const dir of [dataDir, gamesDir]) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
      vi.resetModules();
    },
  };
}
