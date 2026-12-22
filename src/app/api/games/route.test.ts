import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real action, which one test makes fail to reach the 500 path.
vi.mock("@/db/games/actions/create-game", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/db/games/actions/create-game")>();
  return { createGameDb: vi.fn(real.createGameDb) };
});
import { createGameDb } from "@/db/games/actions/create-game";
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

  it("returns a generic 500 and does not broadcast when creation fails unexpectedly", async () => {
    clearBroadcasts();
    vi.mocked(createGameDb).mockRejectedValueOnce(new Error("db exploded"));
    const res = await post(validBody);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: "Internal server error",
    });
    expect(broadcasts()).toEqual([]);
  });
});
