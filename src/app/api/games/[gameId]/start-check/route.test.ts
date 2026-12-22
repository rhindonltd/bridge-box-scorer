import {
  apiRequest,
  createTestGame,
  routeParams,
  seatPair,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { requireGameDb } from "@/db/games";
import { addExpectedLateSeat } from "@/db/games/queries/expected-late-seats";
import { isGameStarted } from "@/db/games/queries/is-game-started";
import { setSectionMovement } from "@/db/games/actions/set-section-movement";
import { GET } from "./route";
const SEATS = ["A1NS", "A1EW", "A2NS", "A2EW", "A3NS", "A3EW"];
function get(gameId: string, token?: string) {
  return GET(
    apiRequest(`/api/games/${gameId}/start-check`, {
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}
async function checkOf(gameId: string, token: string) {
  const res = await get(gameId, token);
  expect(res.status).toBe(200);
  return (await res.json()) as {
    success: boolean;
    result: {
      canStart: boolean;
      sitOutSeat: string | null;
      problems: { code: string }[];
    };
  };
}
/** A 3-table game on a Mitchell movement, with the given seats filled. */
async function gameWithSeats(seats: string[]) {
  const game = await createTestGame({ tables: 3 });
  await setSectionMovement(game.gameId, "A", {
    source: "MITCHELL",
    mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
  });
  for (const seat of seats) await seatPair(game.gameId, seat);
  return game;
}
describe("GET /api/games/[gameId]/start-check", () => {
  it("says the game can start when every seat the movement needs is filled", async () => {
    const { gameId, directorToken } = await gameWithSeats(SEATS);
    const body = await checkOf(gameId, directorToken);
    expect(body.success).toBe(true);
    expect(body.result).toMatchObject({ canStart: true, problems: [] });
    // The check is read-only: nothing is started.
    expect(await isGameStarted(gameId)).toBe(false);
  });
  it("reports the problems when a seat is empty", async () => {
    const { gameId, directorToken } = await gameWithSeats(SEATS.slice(0, 4));
    const { result } = await checkOf(gameId, directorToken);
    expect(result.canStart).toBe(false);
    expect(result.problems.length).toBeGreaterThan(0);
  });
  it("accepts empty seats the director has marked expected late", async () => {
    const { gameId, directorToken } = await gameWithSeats(SEATS.slice(0, 4));
    expect((await checkOf(gameId, directorToken)).result.canStart).toBe(false);
    const db = await requireGameDb(gameId);
    await addExpectedLateSeat(db, "A3NS");
    await addExpectedLateSeat(db, "A3EW");
    expect((await checkOf(gameId, directorToken)).result.canStart).toBe(true);
  });
  it("reports that a movement must be selected when none is", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    await seatPair(gameId, "A1NS");
    const { result } = await checkOf(gameId, directorToken);
    expect(result.canStart).toBe(false);
    expect(result.problems).toContainEqual(
      expect.objectContaining({ code: "NO_MOVEMENT_SELECTED" }),
    );
  });
  it("returns 401 without the game's director token", async () => {
    const { gameId } = await gameWithSeats(SEATS);
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      expect((await get(gameId, token)).status).toBe(401);
    }
  });
  it("returns 404 when the game does not exist", async () => {
    expect((await get("ghost", "tok")).status).toBe(404);
  });
});
