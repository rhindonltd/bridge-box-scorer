import {
  apiRequest,
  broadcasts,
  clearBroadcasts,
  createTestGame,
  routeParams,
} from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The real action, which one test makes fail to reach the 500 path.
vi.mock("@/db/games/actions/update-timer-state", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("@/db/games/actions/update-timer-state")
    >();
  return { updateTimerState: vi.fn(real.updateTimerState) };
});
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { findTimerState } from "@/db/games/queries/find-timer-state";
import { setSectionMovement } from "@/db/games/actions/set-section-movement";
import { finaliseGame } from "@/db/game-index/actions/set-finalised";
import { PUT } from "./route";

const validBody = {
  boardsPerRound: 2,
  totalRounds: 4,
  playDuration: 420,
  moveDuration: 60,
};

function put(gameId: string, section: string, body: unknown, token?: string) {
  return PUT(
    apiRequest(`/api/games/${gameId}/sections/${section}/timer/config`, {
      method: "PUT",
      headers: token ? { "x-director-token": token } : {},
      body,
    }),
    routeParams({ gameId, section }),
  );
}

describe("PUT /api/games/[gameId]/sections/[section]/timer/config", () => {
  it("saves a configured, not started timer and sends it to the section's timer room", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await put(gameId, "A", validBody, directorToken);
    expect(res.status).toBe(200);
    const saved = await findTimerState(gameId, "A");
    expect(saved).toMatchObject({
      phase: null,
      isRunning: false,
      totalRounds: 4,
      playDuration: 420,
      moveDuration: 60,
      requiresDrawBetweenRounds: false,
    });
    expect(broadcasts()).toEqual([
      {
        room: `game:${gameId}:timer:A`,
        event: "timer:sync",
        payload: expect.objectContaining({
          section: "A",
          isRunning: false,
          totalRounds: 4,
        }),
      },
    ]);
  });

  it("overwrites the earlier configuration when saved again", async () => {
    const { gameId, directorToken } = await createTestGame();
    await put(gameId, "A", validBody, directorToken);
    await put(gameId, "A", { ...validBody, totalRounds: 6 }, directorToken);
    expect(await findTimerState(gameId, "A")).toMatchObject({ totalRounds: 6 });
  });

  it.each([
    ["running", { phase: "play" as const, isRunning: true }],
    ["paused", { phase: "play" as const, isRunning: false }],
    ["between rounds", { phase: "move" as const, isRunning: false }],
  ])(
    "returns 409 and replaces nothing when the section's timer is live (%s)",
    async (_, live) => {
      const { gameId, directorToken } = await createTestGame();
      await put(gameId, "A", validBody, directorToken);
      const started = {
        ...(await findTimerState(gameId, "A"))!,
        ...live,
        remainingMs: 5_000,
      };
      await updateTimerState(gameId, "A", started);
      clearBroadcasts();
      const res = await put(
        gameId,
        "A",
        { ...validBody, totalRounds: 9 },
        directorToken,
      );
      expect(res.status).toBe(409);
      await expect(res.json()).resolves.toEqual({
        success: false,
        error:
          "This timer is already in use. Change it from the timer controls.",
      });
      expect(await findTimerState(gameId, "A")).toEqual(started);
      expect(broadcasts()).toEqual([]);
    },
  );

  it("marks a Swiss section as needing a draw between rounds", async () => {
    const { gameId, directorToken } = await createTestGame();
    await setSectionMovement(gameId, "A", {
      source: "SWISS",
      swiss: { tables: 5, rounds: 7, boardsPerRound: 7 },
    });
    // The form sends 4 rounds; the event's own count (7) is what is saved.
    await put(gameId, "A", validBody, directorToken);
    expect(await findTimerState(gameId, "A")).toMatchObject({
      requiresDrawBetweenRounds: true,
      totalRounds: 7,
    });
  });

  it("does not mark a Mitchell section as needing a draw between rounds", async () => {
    const { gameId, directorToken } = await createTestGame();
    await setSectionMovement(gameId, "A", {
      source: "MITCHELL",
      mitchell: { tables: 5, rounds: 8, boardsPerRound: 3 },
    });
    await put(gameId, "A", validBody, directorToken);
    expect(await findTimerState(gameId, "A")).toMatchObject({
      requiresDrawBetweenRounds: false,
    });
  });

  it("keeps the breaks and warning time in the saved state", async () => {
    const { gameId, directorToken } = await createTestGame();
    const breaks = [{ afterRound: 2, mode: "duration", durationSeconds: 300 }];
    await put(
      gameId,
      "A",
      { ...validBody, warningSeconds: 30, breaks },
      directorToken,
    );
    expect(await findTimerState(gameId, "A")).toMatchObject({
      warningSeconds: 30,
      breaks,
    });
  });

  it("returns 400 and saves nothing for an invalid body", async () => {
    const { gameId, directorToken } = await createTestGame();
    for (const body of [
      { playDuration: 420 },
      { ...validBody, playDuration: 0 },
    ]) {
      const res = await put(gameId, "A", body, directorToken);
      expect(res.status).toBe(400);
    }
    expect(await findTimerState(gameId, "A")).toBeNull();
    expect(broadcasts()).toEqual([]);
  });

  it("returns 401 and saves nothing without the game's director token", async () => {
    const { gameId } = await createTestGame();
    const res = await put(gameId, "A", validBody);
    expect(res.status).toBe(401);
    expect(await findTimerState(gameId, "A")).toBeNull();
  });

  it("returns 409 and saves nothing once the game is finalised", async () => {
    const { gameId, directorToken } = await createTestGame();
    await finaliseGame(gameId);
    const res = await put(gameId, "A", validBody, directorToken);
    expect(res.status).toBe(409);
    expect(await findTimerState(gameId, "A")).toBeNull();
  });

  it("returns 404 for a game that does not exist", async () => {
    const res = await put("no-such-game", "A", validBody, "tok");
    expect(res.status).toBe(404);
  });

  it("returns a generic 500 and sends nothing when saving fails unexpectedly", async () => {
    const { gameId, directorToken } = await createTestGame();
    vi.mocked(updateTimerState).mockRejectedValueOnce(new Error("DB error"));
    const res = await put(gameId, "A", validBody, directorToken);
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(broadcasts()).toEqual([]);
  });
  it("returns 400 and saves nothing when the body is not valid JSON", async () => {
    const { gameId, directorToken } = await createTestGame();
    const res = await PUT(
      apiRequest(`/api/games/${gameId}/sections/A/timer/config`, {
        method: "PUT",
        headers: { "x-director-token": directorToken },
        body: "{not json",
      }),
      routeParams({ gameId, section: "A" }),
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "Invalid timer configuration",
    });
    expect(await findTimerState(gameId, "A")).toBeNull();
    expect(broadcasts()).toEqual([]);
  });
});
