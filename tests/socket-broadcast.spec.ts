import { test, expect } from "@playwright/test";
import { io as ioClient, type Socket } from "socket.io-client";

import { E2E_BASE_URL } from "./e2e-env";

/**
 * An HTTP change reaches a connected device (browser-free, built app).
 *
 * The app runs as two bundles: the custom server (which owns Socket.IO) and
 * the Next.js route handlers. A route handler broadcasts through the Socket.IO
 * server the custom server created, which they share on `globalThis` (see
 * "Cross-bundle server singletons" in docs/architecture.md). If that sharing
 * breaks, every HTTP change still succeeds and is saved, but no device is told.
 * Unit and integration tests run in one process and cannot see this; only the
 * built app can, so this runs on every pull request.
 *
 * Three routes, each notifying a different way: every device (create,
 * `games:changed`), one game's room (update, `game:changed`) and both once the
 * game is gone (delete). Each device then reads over HTTP, as a screen does.
 */

const WAIT_MS = 10_000;

/** Connect a raw Socket.IO client to the E2E server. */
async function connect(): Promise<Socket> {
  const socket = ioClient(E2E_BASE_URL, { forceNew: true });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("connect timeout")),
      WAIT_MS,
    );
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  return socket;
}

/** Start listening for `event` now; resolves with its payload when it arrives. */
function expectEvent<T = any>(socket: Socket, event: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(new Error(`"${event}" was not broadcast within ${WAIT_MS} ms`)),
      WAIT_MS,
    );
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

test.describe("HTTP changes reach connected devices", () => {
  test("create, update and delete each broadcast from the route bundle", async ({
    request,
  }) => {
    const device = await connect();
    let gameId = "";
    let directorToken = "";
    try {
      // Create: a global notification, so no room needed.
      const listed = expectEvent(device, "games:changed");
      const created = await request.post("/api/games", {
        data: {
          eventName: `Broadcast ${Date.now()}`,
          director: "E2E Director",
          gameType: "PAIRS",
          sectionName: "",
          eventDate: new Date().toISOString().slice(0, 10),
          tables: 3,
        },
      });
      expect(created.status()).toBe(201);
      ({
        game: { gameId },
        directorToken,
      } = (await created.json()).result);
      expect(await listed).toBeUndefined();
      // What the lobby does on the notification: read the list again.
      const joinable = await request.get("/api/games/joinable");
      expect(
        ((await joinable.json()).result.games as { gameId: string }[]).some(
          (g) => g.gameId === gameId,
        ),
      ).toBe(true);

      // Update: a notification to the game's room.
      await new Promise<void>((resolve) =>
        device.emit("game:join", { gameId }, () => resolve()),
      );
      const updated = expectEvent<{ gameId: string; topics: string[] }>(
        device,
        "game:changed",
      );
      const put = await request.put(`/api/games/${gameId}/tournament-level`, {
        headers: { "x-director-token": directorToken },
        data: { tournamentLevel: "NATIONAL_HEAT" },
      });
      expect(put.ok()).toBe(true);
      expect(await updated).toEqual({ gameId, topics: ["game"] });
      const read = await request.get(`/api/games/${gameId}`);
      expect((await read.json()).result.game.tournamentLevel).toBe(
        "NATIONAL_HEAT",
      );

      // Delete: the room is told once the game is gone, and so is every
      // lobby.
      const deleted = expectEvent<{ gameId: string }>(device, "game:changed");
      const delisted = expectEvent(device, "games:changed");
      const del = await request.delete(`/api/games/${gameId}/delete`, {
        headers: { "x-director-token": directorToken },
      });
      expect(del.ok()).toBe(true);
      expect(await deleted).toEqual({ gameId, topics: ["game"] });
      await delisted;
      expect((await request.get(`/api/games/${gameId}`)).status()).toBe(404);
      gameId = "";
    } finally {
      device.disconnect();
      if (gameId) {
        await request.delete(`/api/games/${gameId}/delete`, {
          headers: { "x-director-token": directorToken },
        });
      }
    }
  });
});
