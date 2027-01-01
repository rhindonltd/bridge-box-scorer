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
 * Three routes, each broadcasting a different way: to every device (create),
 * to one game's room (update) and to the room as the game goes (delete).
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
      // Create: a global broadcast, so no room needed.
      const listed = expectEvent<{ joinableGames: { gameId: string }[] }>(
        device,
        "joinable-games",
      );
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
      expect(
        (await listed).joinableGames.some((g) => g.gameId === gameId),
      ).toBe(true);

      // Update: a broadcast to the game's room.
      await new Promise<void>((resolve) =>
        device.emit("game:join", { gameId }, () => resolve()),
      );
      const updated = expectEvent<{ game: { tournamentLevel: string } }>(
        device,
        "game:updated",
      );
      const put = await request.put(`/api/games/${gameId}/tournament-level`, {
        headers: { "x-director-token": directorToken },
        data: { tournamentLevel: "NATIONAL_HEAT" },
      });
      expect(put.ok()).toBe(true);
      expect((await updated).game.tournamentLevel).toBe("NATIONAL_HEAT");

      // Delete: the room hears the game is gone.
      const deleted = expectEvent(device, "game:deleted");
      const del = await request.delete(`/api/games/${gameId}/delete`, {
        headers: { "x-director-token": directorToken },
      });
      expect(del.ok()).toBe(true);
      await deleted;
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
