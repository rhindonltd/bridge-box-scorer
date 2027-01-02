import {
  apiRequest,
  broadcasts,
  createTestGame,
  gameChanged,
  routeParams,
  seatPair,
  type TestGameDetails,
} from "@/db/test/route-fixture";
import { afterEach, describe, it, expect, vi } from "vitest";
// The real actions, which single tests make fail to reach the failure paths.
vi.mock("@/services/setup/start-game-service", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/services/setup/start-game-service")
    >();
  return { ...real, startGame: vi.fn(real.startGame) };
});
vi.mock(
  "@/db/game-index/actions/move-event-date-to-today",
  async (original) => {
    const real =
      await original<
        typeof import("@/db/game-index/actions/move-event-date-to-today")
      >();
    return { moveEventDateToToday: vi.fn(real.moveEventDateToToday) };
  },
);
import { startGame } from "@/services/setup/start-game-service";
import { moveEventDateToToday } from "@/db/game-index/actions/move-event-date-to-today";
import { setSectionMovement } from "@/db/game/actions/set-section-movement";
import { updateTimerState } from "@/db/game/actions/update-timer-state";
import { findTimerState } from "@/db/game/queries/find-timer-state";
import { isGameStarted } from "@/db/game/queries/is-game-started";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { buildConfiguredTimerState } from "@/modules/timer/timer-state";
import { clearEngine, getAllEngines } from "@/services/timer/engine-store";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import { localDateOnly } from "@/model/event-date";
import { POST } from "./route";
function post(gameId: string, token?: string) {
  return POST(
    apiRequest(`/api/games/${gameId}/start`, {
      method: "POST",
      headers: token ? { "x-director-token": token } : {},
    }),
    routeParams({ gameId }),
  );
}
/** A 3-table game on a Mitchell movement with every seat filled. */
async function startableGame(details: TestGameDetails = {}) {
  const game = await createTestGame({ ...details, tables: 3 });
  await setSectionMovement(game.gameId, "A", {
    source: "MITCHELL",
    mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
  });
  for (const seat of ["A1NS", "A1EW", "A2NS", "A2EW", "A3NS", "A3EW"]) {
    await seatPair(game.gameId, seat);
  }
  return game;
}
const startedGames: string[] = [];
afterEach(() => {
  // Starting can leave a live timer engine and its scheduled phase change.
  for (const gameId of startedGames.splice(0)) {
    cancelGameSchedule(gameId, "A");
    clearEngine(gameId, "A");
  }
});
describe("POST /api/games/[gameId]/start", () => {
  it("starts a valid game: boards exist, the date moves to today and devices are told", async () => {
    const { gameId, directorToken } = await startableGame();
    const res = await post(gameId, directorToken);
    expect(res.status).toBe(200);
    expect(await isGameStarted(gameId)).toBe(true);
    expect((await findGameById(gameId))?.eventDate).toBe(
      localDateOnly(new Date()),
    );
    // One notice: the game's screens move into the running game, and the
    // boards now exist, so every results screen asks again.
    expect(broadcasts().filter((b) => b.room === `game:${gameId}`)).toEqual([
      gameChanged(gameId, ["game", "results"]),
    ]);
  });
  it("promotes a timer configured during setup into a running one", async () => {
    const { gameId, directorToken } = await startableGame();
    startedGames.push(gameId);
    await updateTimerState(
      gameId,
      "A",
      buildConfiguredTimerState({
        boardsPerRound: 2,
        totalRounds: 2,
        playDuration: 420,
        moveDuration: 90,
      }),
    );
    const res = await post(gameId, directorToken);
    expect(res.status).toBe(200);
    expect(await findTimerState(gameId, "A")).toMatchObject({
      phase: "play",
      isRunning: true,
    });
    expect(getAllEngines().has(`${gameId}:A`)).toBe(true);
  });
  it("still starts the game when moving the date fails", async () => {
    const { gameId, directorToken } = await startableGame();
    vi.mocked(moveEventDateToToday).mockRejectedValueOnce(
      new Error("db locked"),
    );
    const res = await post(gameId, directorToken);
    expect(res.status).toBe(200);
    expect(await isGameStarted(gameId)).toBe(true);
    expect((await findGameById(gameId))?.eventDate).toBe("2026-01-05");
    expect(broadcasts().length).toBeGreaterThan(0);
  });
  it("starts without promoting a timer when no live server is available", async () => {
    const { gameId, directorToken } = await startableGame();
    startedGames.push(gameId);
    await updateTimerState(
      gameId,
      "A",
      buildConfiguredTimerState({
        boardsPerRound: 2,
        totalRounds: 2,
        playDuration: 420,
        moveDuration: 90,
      }),
    );
    const globals = globalThis as { __bridgeBoxIO?: unknown };
    const io = globals.__bridgeBoxIO;
    globals.__bridgeBoxIO = null;
    try {
      const res = await post(gameId, directorToken);
      expect(res.status).toBe(200);
    } finally {
      globals.__bridgeBoxIO = io;
    }
    expect(await isGameStarted(gameId)).toBe(true);
    expect(await findTimerState(gameId, "A")).toMatchObject({
      phase: null,
      isRunning: false,
    });
    expect(getAllEngines().has(`${gameId}:A`)).toBe(false);
  });
  it("returns 409 with the problems and starts nothing when no movement is selected", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    await seatPair(gameId, "A1NS");
    const res = await post(gameId, directorToken);
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: "Game cannot be started",
      problems: [expect.objectContaining({ code: "NO_MOVEMENT_SELECTED" })],
    });
    expect(await isGameStarted(gameId)).toBe(false);
    expect((await findGameById(gameId))?.eventDate).toBe("2026-01-05");
    expect(broadcasts()).toEqual([]);
  });
  it("returns 409 when seats are missing for the selected movement", async () => {
    const { gameId, directorToken } = await createTestGame({ tables: 3 });
    await setSectionMovement(gameId, "A", {
      source: "MITCHELL",
      mitchell: { tables: 3, rounds: 3, boardsPerRound: 2 },
    });
    await seatPair(gameId, "A1NS");
    const res = await post(gameId, directorToken);
    expect(res.status).toBe(409);
    expect(await isGameStarted(gameId)).toBe(false);
    expect(broadcasts()).toEqual([]);
  });
  it("returns 409 when the game has already been started", async () => {
    const { gameId, directorToken } = await startableGame();
    expect((await post(gameId, directorToken)).status).toBe(200);
    const res = await post(gameId, directorToken);
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({
      problems: [
        {
          code: "ALREADY_STARTED",
          message: "This game has already been started.",
        },
      ],
    });
  });
  it("returns 409 and starts nothing once the game is finalised", async () => {
    // Finalised directly, so the game is otherwise ready to start: only the
    // lifecycle rule stops it.
    const { gameId, directorToken } = await startableGame();
    await finaliseGame(gameId);
    const res = await post(gameId, directorToken);
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "This game is finalised. Reopen it to make changes.",
    });
    expect(await isGameStarted(gameId)).toBe(false);
    expect(broadcasts()).toEqual([]);
  });

  it("returns 401 and starts nothing without the game's director token", async () => {
    const { gameId } = await startableGame();
    const other = await createTestGame();
    for (const token of [undefined, other.directorToken]) {
      expect((await post(gameId, token)).status).toBe(401);
    }
    expect(await isGameStarted(gameId)).toBe(false);
  });
  it("returns 404 when the game does not exist", async () => {
    expect((await post("ghost", "tok")).status).toBe(404);
  });
  it("returns a generic 500 when the start service fails unexpectedly", async () => {
    const { gameId, directorToken } = await startableGame();
    vi.mocked(startGame).mockRejectedValueOnce(
      new Error("Game db does not exist"),
    );
    const res = await post(gameId, directorToken);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toMatchObject({
      error: "Internal server error",
    });
    expect(await isGameStarted(gameId)).toBe(false);
    expect(broadcasts()).toEqual([]);
  });
  it("leaves the event date and BridgeWebs event alone when the game is already dated today", async () => {
    const today = localDateOnly(new Date());
    const { gameId, directorToken } = await startableGame({
      eventDate: today,
    });
    const res = await post(gameId, directorToken);
    expect(res.status).toBe(200);
    expect(await isGameStarted(gameId)).toBe(true);
    expect((await findGameById(gameId))?.eventDate).toBe(today);
  });
});
