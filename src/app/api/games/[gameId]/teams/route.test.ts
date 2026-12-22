import {
  apiRequest,
  createTestGame,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { createPairWithPlayers } from "@/db/games/actions/create-pair-with-players";
import { GET } from "./route";
function get(gameId: string, token?: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/teams`, {
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}
async function seat(
  gameId: string,
  initialSeat: "A1NS" | "A1EW",
  teamName?: string,
) {
  await createPairWithPlayers(gameId, {
    initialSeat,
    player1: { firstName: "Ann", lastName: `${initialSeat}-N` },
    player2: { firstName: "Bob", lastName: `${initialSeat}-S` },
    secretKey: `key-${initialSeat}-${crypto.randomUUID()}`,
    teamName,
  });
}
describe("GET /api/games/[gameId]/teams", () => {
  it("returns the roster of a teams event: each team with its two seats", async () => {
    const { gameId, directorToken } = await createTestGame({
      gameType: "TEAMS",
      eventFormat: "STANDARD",
      scoringType: "IMP",
    });
    await seat(gameId, "A1NS", "Lions");
    await seat(gameId, "A1EW");
    const res = await get(gameId, directorToken);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      result: {
        roster: {
          teamId: string;
          name: string;
          status: string;
          seats: { seat: string; label: string }[];
        }[];
      };
    };
    expect(body.success).toBe(true);
    expect(body.result.roster).toHaveLength(1);
    expect(body.result.roster[0]).toMatchObject({
      teamId: "A1NS",
      name: "Lions",
      status: "ACTIVE",
    });
    expect(body.result.roster[0].seats.map((s) => [s.seat, s.label])).toEqual([
      ["A1NS", "Home"],
      ["A1EW", "Away"],
    ]);
  });
  it("returns an empty roster for a teams event with no complete team", async () => {
    const { gameId, directorToken } = await createTestGame({
      gameType: "TEAMS",
      eventFormat: "STANDARD",
      scoringType: "IMP",
    });
    await seat(gameId, "A1NS");
    const res = await get(gameId, directorToken);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { roster: [] },
    });
  });
  it("returns an empty roster for a pairs event, even with a table seated", async () => {
    const { gameId, directorToken } = await createTestGame();
    await seat(gameId, "A1NS");
    await seat(gameId, "A1EW");
    const res = await get(gameId, directorToken);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { roster: [] },
    });
  });
  it("returns 401 without the game's director token", async () => {
    const { gameId } = await createTestGame({ gameType: "TEAMS" });
    expect((await get(gameId)).status).toBe(401);
  });
  it("returns 404 when the game does not exist", async () => {
    expect((await get("ghost", "tok")).status).toBe(404);
  });
});
