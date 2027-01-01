/**
 * Real databases for API route tests.
 *
 * Importing this module (first, before the route under test) points
 * `DATABASE_URL` and `DATABASE_GAMES_URL` at a fresh temp directory and
 * migrates the system, game-index and players databases into it, so the route
 * runs against real SQLite with its real queries, actions and token checks.
 * The directory is removed after the test file.
 *
 * A test file gets one set of databases. Each test makes its own game with
 * {@link createTestGame} (games have their own database file), so tests do not
 * see each other's games; only the shared lists (all games, sessions) grow.
 *
 * Broadcasts go to a recording stand-in for the Socket.IO server; read them
 * with {@link broadcasts} and reset them with {@link clearBroadcasts}.
 */
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { afterAll } from "vitest";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { NextRequest } from "next/server";
import type { BoardOutcome } from "@/model/score";
import type { ChangeTopic } from "@/socket/socket-events";
import type { SelectedMovement } from "@/model/selected-movement";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "bbs-route-"));
const dataDir = path.join(root, "data");
const gamesDir = path.join(root, "games");
fs.mkdirSync(dataDir);
fs.mkdirSync(gamesDir);
process.env.DATABASE_URL = dataDir;
process.env.DATABASE_GAMES_URL = gamesDir;

for (const name of ["system", "game-index", "players"]) {
  const sqlite = new Database(path.join(dataDir, `${name}.db`));
  migrate(drizzle(sqlite), { migrationsFolder: `./drizzle/${name}` });
  sqlite.close();
}

/** One message the route sent through the Socket.IO server. */
export interface Broadcast {
  /** The room it went to, or null for a send to every client. */
  room: string | null;
  event: string;
  payload: unknown;
}

const sent: Broadcast[] = [];
const toRoom = (room: string | null) => ({
  emit: (event: string, payload?: unknown) => {
    sent.push({ room, event, payload });
    return true;
  },
});
(globalThis as { __bridgeBoxIO?: unknown }).__bridgeBoxIO = {
  to: (room: string) => toRoom(room),
  emit: (event: string, payload?: unknown) => toRoom(null).emit(event, payload),
  sockets: { adapter: { rooms: new Map() } },
};

afterAll(() => {
  (globalThis as { __bridgeBoxIO?: unknown }).__bridgeBoxIO = null;
  fs.rmSync(root, { recursive: true, force: true });
});

/** Everything broadcast since the last {@link clearBroadcasts}. */
export function broadcasts(): Broadcast[] {
  return [...sent];
}

/**
 * The `game:changed` notification a route sends to a game's room after a
 * change, naming its topics. HTTP routes never name sections: their changes
 * may touch any section.
 */
export function gameChanged(gameId: string, topics: ChangeTopic[]): Broadcast {
  return {
    room: `game:${gameId}`,
    event: "game:changed",
    payload: { gameId, topics },
  };
}
/**
 * The `game:changed` notification a route sends after changing something the
 * results screens read, and nothing else.
 */
export function resultsChanged(gameId: string): Broadcast {
  return gameChanged(gameId, ["results"]);
}
/** The `games:changed` notification to every device: the game list changed. */
export function gamesChanged(): Broadcast {
  return { room: null, event: "games:changed", payload: undefined };
}

export function clearBroadcasts(): void {
  sent.length = 0;
}

/** The game details the create-game form sends. */
export interface TestGameDetails {
  eventName?: string;
  director?: string;
  gameType?: "PAIRS" | "TEAMS";
  eventFormat?: string;
  scoringType?: string;
  sectionName?: string;
  eventDate?: string;
  tables?: number;
}

/**
 * Create a game the way a director does (through `POST /api/games`), returning
 * its id and the creator's director token.
 */
export async function createTestGame(
  details: TestGameDetails = {},
): Promise<{ gameId: string; directorToken: string }> {
  const { POST } = await import("@/app/api/games/route");
  const res = await POST(
    apiRequest("/api/games", {
      method: "POST",
      body: {
        eventName: "Test Pairs",
        director: "Test Director",
        gameType: "PAIRS",
        sectionName: "",
        eventDate: "2026-01-05",
        tables: 4,
        ...details,
      },
    }),
  );
  /* v8 ignore next 3 -- only fires when the test setup itself is broken */
  if (res.status !== 201) {
    throw new Error(`createTestGame failed: ${res.status} ${await res.text()}`);
  }
  const { result } = (await res.json()) as {
    result: { game: { gameId: string }; directorToken: string };
  };
  clearBroadcasts();
  return { gameId: result.game.gameId, directorToken: result.directorToken };
}

/** Sign in as admin with a fresh session, returning its token. */
export async function createAdminToken(): Promise<string> {
  const { createLoginSession } =
    await import("@/db/system/actions/create-login-session");
  const token = `admin-${crypto.randomUUID()}`;
  await createLoginSession({ token, gameId: null, role: "ADMIN" });
  return token;
}

/** A request to `url` with an optional JSON body. */
export function apiRequest(
  url: string,
  {
    method = "GET",
    headers = {},
    body,
  }: { method?: string; headers?: Record<string, string>; body?: unknown } = {},
): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers:
      body === undefined
        ? headers
        : { "content-type": "application/json", ...headers },
    body:
      body === undefined
        ? undefined
        : typeof body === "string"
          ? body
          : JSON.stringify(body),
  });
}

/** The second argument Next passes a dynamic route handler. */
export function routeParams<T extends Record<string, string>>(params: T) {
  return { params: Promise.resolve(params) };
}

/**
 * Migrate the movements database and load the stored catalogue from the
 * movement files, as the appliance does on setup. Slow-ish (it parses the
 * whole library), so only tests of movement routes call it, once per file.
 */
export async function loadMovementCatalog(): Promise<void> {
  const { runCatalogMigrations, refreshCatalog } =
    await import("@/modules/movement-catalog/server");
  await runCatalogMigrations();
  await refreshCatalog();
}

/**
 * Seat a pair at `seat` in `gameId` (players named after the seat), returning
 * the seat's player token.
 */
export async function seatPair(
  gameId: string,
  seat: string,
): Promise<{ seat: string; token: string }> {
  const { createPlayer } = await import("@/db/test/create-player");
  const { createParticipant } = await import("@/db/test/create-participant");
  const token = `player-${seat}-${crypto.randomUUID()}`;
  const p1 = await createPlayer(gameId, { firstName: "Ann", lastName: seat });
  const p2 = await createPlayer(gameId, { firstName: "Bob", lastName: seat });
  await createParticipant(gameId, {
    type: "PAIR",
    initialSeat: seat,
    player1: p1.id,
    player2: p2.id,
    secretKey: token,
  } as never);
  return { seat, token };
}

/** The six seats of the three-table Mitchell that {@link startTestGame} plays. */
const STARTED_GAME_SEATS = [
  "A1NS",
  "A1EW",
  "A2NS",
  "A2EW",
  "A3NS",
  "A3EW",
] as const;

/**
 * A started game: three tables of Mitchell (3 rounds of 2 boards) unless
 * `options.movement` names another three-table movement (a Swiss event),
 * every seat taken, started through the real `POST /api/games/[gameId]/start`.
 * `options.beforeStart` runs once the seats are taken (e.g. to configure a
 * timer, which the start promotes). Returns the director token and each
 * seat's player token.
 */
export async function startTestGame(
  details: TestGameDetails = {},
  options: {
    movement?: SelectedMovement;
    beforeStart?: (game: {
      gameId: string;
      directorToken: string;
    }) => Promise<void>;
  } = {},
): Promise<{
  gameId: string;
  directorToken: string;
  tokens: Record<string, string>;
}> {
  const game = await createTestGame({ ...details, tables: 3 });
  const { setSectionMovement } =
    await import("@/db/games/actions/set-section-movement");
  await setSectionMovement(
    game.gameId,
    "A",
    options.movement ?? {
      source: "MITCHELL",
      mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
    },
  );
  const tokens: Record<string, string> = {};
  for (const seat of STARTED_GAME_SEATS) {
    tokens[seat] = (await seatPair(game.gameId, seat)).token;
  }
  await options.beforeStart?.(game);
  const { POST } = await import("@/app/api/games/[gameId]/start/route");
  const res = await POST(
    apiRequest(`/api/games/${game.gameId}/start`, {
      method: "POST",
      headers: { "x-director-token": game.directorToken },
    }),
    routeParams({ gameId: game.gameId }),
  );
  /* v8 ignore next 3 -- only fires when the test setup itself is broken */
  if (res.status !== 200) {
    throw new Error(`startTestGame failed: ${res.status} ${await res.text()}`);
  }
  clearBroadcasts();
  return { ...game, tokens };
}

/**
 * Confirm board results (all 3NT making) in a started game: every board, the
 * first `count`, or all but the last `leave`.
 */
export async function confirmBoards(
  gameId: string,
  { count, leave = 0 }: { count?: number; leave?: number } = {},
): Promise<void> {
  const { requireGameDb } = await import("@/db/games");
  const { boards } = await import("@/db/games/tables/boards");
  const { confirmBoardResult } =
    await import("@/db/games/actions/set-board-result");
  const db = await requireGameDb(gameId);
  const rows = await db.select().from(boards);
  for (const row of rows.slice(0, count ?? rows.length - leave)) {
    await confirmBoardResult(db, row, "3NTN=");
  }
}

/**
 * Give a game one played board: A1NS against A1EW on board 1 in round 1,
 * with no result yet or the given confirmed result. Enough for the game to
 * count as started (or, when confirmed, complete) without a movement.
 */
export async function addPlayedBoard(
  gameId: string,
  confirmedResult: BoardOutcome | null = null,
): Promise<void> {
  const { requireGameDb } = await import("@/db/games");
  const { matches } = await import("@/db/games/tables/matches");
  const { createBoard } = await import("@/db/test/create-board");
  const db = await requireGameDb(gameId);
  const [match] = await db
    .insert(matches)
    .values({
      section: "A",
      roundNumber: 1,
      kind: "PAIRS",
      scoredAsUnit: false,
      home: "A1NS",
      opponent: "A1EW",
      boardStart: 1,
      boardEnd: 1,
    })
    .returning({ id: matches.id });
  await createBoard(gameId, {
    section: "A",
    roundNumber: 1,
    tableNumber: 1,
    boardNumber: 1,
    copy: "A",
    ns: "A1NS",
    ew: "A1EW",
    status: confirmedResult ? "CONFIRMED" : null,
    confirmedResult,
    matchId: match.id,
  });
}

/**
 * A finalised game ready to export: A1NS and A1EW seated, board 1 played as
 * 3NT making, then finalised.
 */
export async function finalisedGameWithResult(
  details: TestGameDetails = {},
): Promise<{ gameId: string; directorToken: string }> {
  const game = await createTestGame(details);
  await seatPair(game.gameId, "A1NS");
  await seatPair(game.gameId, "A1EW");
  await addPlayedBoard(game.gameId, "3NTN=");
  const { finaliseGame } =
    await import("@/db/game-index/actions/set-finalised");
  await finaliseGame(game.gameId);
  return game;
}
