import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real actions, which some tests make fail part-way through a create.
vi.mock("@/db/games/actions/create-game", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/db/games/actions/create-game")>();
  return { createGameDb: vi.fn(real.createGameDb) };
});
vi.mock("@/db/system/actions/create-login-session", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/system/actions/create-login-session")
    >();
  return { createLoginSession: vi.fn(real.createLoginSession) };
});
vi.mock("@/socket/broadcast/joinable-broadcast", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/socket/broadcast/joinable-broadcast")
    >();
  return { broadcastJoinableGames: vi.fn(real.broadcastJoinableGames) };
});
import { createGameDb } from "@/db/games/actions/create-game";
import { createLoginSession } from "@/db/system/actions/create-login-session";
import { broadcastJoinableGames } from "@/socket/broadcast/joinable-broadcast";
import fs from "fs";
import path from "path";
import { eq } from "drizzle-orm";
import { games } from "@/db/game-index/schema";
import { getDb as getIndexDb } from "@/db/game-index";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { getDb } from "@/db/games";
import { localDateOnly } from "@/model/event-date";
import { POST } from "./route";
import { POST as addSection } from "./[gameId]/sections/route";

/** A date safely in the future, so the new game stays joinable. */
function futureDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  return localDateOnly(date);
}

const validBody = {
  eventName: "Monday Pairs",
  director: "Jane",
  gameType: "PAIRS",
  sectionName: "",
  eventDate: futureDate(),
  tables: 4,
  leadCardRequired: true,
};

/** The game-index rows for an event name (each test uses its own name). */
function gamesNamed(eventName: string) {
  return getIndexDb()
    .select()
    .from(games)
    .where(eq(games.eventName, eventName))
    .all();
}

/** The game database files on disk. */
function gameDbFiles(): string[] {
  return fs.readdirSync(process.env.DATABASE_GAMES_URL!);
}

function post(body: unknown) {
  return POST(apiRequest("/api/games", { method: "POST", body }));
}

type Created = {
  result: { game: { gameId: string }; directorToken: string };
};

describe("POST /api/games", () => {
  it("creates the game and its database, makes the caller director and tells every device", async () => {
    clearBroadcasts();
    const res = await post(validBody);
    expect(res.status).toBe(201);
    const { result } = (await res.json()) as Created;
    const gameId = result.game.gameId;
    const directorToken = result.directorToken;

    expect(await findGameById(gameId)).toMatchObject({
      gameId,
      eventName: "Monday Pairs",
      director: "Jane",
      gameType: "PAIRS",
      eventDate: futureDate(),
      tables: 4,
      leadCardRequired: true,
      finalisedAt: null,
    });
    expect(await getDb(gameId)).toBeTruthy();

    // The returned token is a director session for this game: it is accepted
    // where a director is required.
    const added = await addSection(
      apiRequest(`/api/games/${gameId}/sections`, {
        method: "POST",
        headers: { "x-director-token": directorToken },
        body: { section: "B", tables: 2 },
      }),
      routeParams({ gameId }),
    );
    expect(added.status).toBe(200);

    const joinable = broadcasts().find((b) => b.event === "joinable-games");
    expect(joinable).toMatchObject({ room: null });
    expect(
      (joinable?.payload as { joinableGames: { gameId: string }[] })
        .joinableGames,
    ).toEqual(expect.arrayContaining([expect.objectContaining({ gameId })]));
  });

  it("stores the event format (e.g. a Swiss game)", async () => {
    const res = await post({ ...validBody, eventFormat: "SWISS" });
    expect(res.status).toBe(201);
    const { result } = (await res.json()) as Created;
    expect((await findGameById(result.game.gameId))?.eventFormat).toBe("SWISS");
  });

  it.each(["IMP", "IMP_VP", "BAM", "PAB"])(
    "stores a teams game's scoring method (%s)",
    async (scoringType) => {
      const res = await post({ ...validBody, gameType: "TEAMS", scoringType });
      expect(res.status).toBe(201);
      const { result } = (await res.json()) as Created;
      expect((await findGameById(result.game.gameId))?.scoringType).toBe(
        scoringType,
      );
    },
  );
  it.each(["IMP", "IMP_VP", "BAM", "PAB"])(
    "rejects a pairs game scored by teams scoring (%s)",
    async (scoringType) => {
      const eventName = `Pairs by ${scoringType}`;
      const res = await post({
        ...validBody,
        eventName,
        eventFormat: "SWISS",
        scoringType,
      });
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({
        success: false,
        error: `A pairs game cannot be scored by ${scoringType}`,
      });
      expect(gamesNamed(eventName)).toHaveLength(0);
    },
  );

  it("rejects a teams game scored by matchpoints", async () => {
    const res = await post({
      ...validBody,
      eventName: "Teams by MP",
      gameType: "TEAMS",
      scoringType: "MP",
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "A teams game cannot be scored by MP",
    });
  });

  it.each([
    ["STANDARD", "IMP"],
    ["SWISS", "IMP_VP"],
  ])(
    "gives a %s teams game with no scoring its default (%s)",
    async (eventFormat, expected) => {
      const res = await post({
        ...validBody,
        eventName: `Teams ${eventFormat}`,
        gameType: "TEAMS",
        eventFormat,
      });
      expect(res.status).toBe(201);
      const { result } = (await res.json()) as Created;
      expect((await findGameById(result.game.gameId))?.scoringType).toBe(
        expected,
      );
    },
  );

  it("rejects an unknown event format", async () => {
    clearBroadcasts();
    const res = await post({ ...validBody, eventFormat: "ROUND_ROBIN" });
    expect(res.status).toBe(400);
    expect(broadcasts()).toEqual([]);
  });

  it("rejects an event date that is not date-only", async () => {
    clearBroadcasts();
    const res = await post({
      ...validBody,
      eventDate: `${futureDate()}T10:00:00.000Z`,
    });
    expect(res.status).toBe(400);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 400 for an invalid body", async () => {
    clearBroadcasts();
    const res = await post({ eventName: "" });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: "Invalid game details",
    });
    expect(broadcasts()).toEqual([]);
  });

  it("returns 400 when the body is not JSON", async () => {
    const res = await post("not json");
    expect(res.status).toBe(400);
  });

  it("returns a generic 500, broadcasts nothing and leaves no game when the database can't be made", async () => {
    clearBroadcasts();
    vi.mocked(createGameDb).mockRejectedValueOnce(new Error("db exploded"));
    const res = await post({ ...validBody, eventName: "No database" });
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: "Internal server error",
    });
    expect(broadcasts()).toEqual([]);
    expect(gamesNamed("No database")).toEqual([]);
  });

  it("leaves no game or database behind when the director session can't be made", async () => {
    const filesBefore = gameDbFiles();
    vi.mocked(createLoginSession).mockRejectedValueOnce(new Error("disk full"));
    const res = await post({ ...validBody, eventName: "No director" });
    expect(res.status).toBe(500);
    expect(gamesNamed("No director")).toEqual([]);
    expect(gameDbFiles()).toEqual(filesBefore);
  });

  it("still reports success when the new game can't be announced", async () => {
    vi.mocked(broadcastJoinableGames).mockRejectedValueOnce(
      new Error("socket down"),
    );
    const res = await post({ ...validBody, eventName: "Quiet game" });
    expect(res.status).toBe(201);
    const { result } = (await res.json()) as Created;
    expect(gamesNamed("Quiet game")).toHaveLength(1);
    expect(await getDb(result.game.gameId)).toBeTruthy();
    expect(
      fs.existsSync(
        path.join(process.env.DATABASE_GAMES_URL!, `${result.game.gameId}.db`),
      ),
    ).toBe(true);
  });
});
