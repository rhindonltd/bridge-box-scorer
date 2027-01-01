import { test, expect } from "@playwright/test";
import { io as ioClient, type Socket } from "socket.io-client";

import { E2E_BASE_URL } from "./e2e-env";
import { seedGame } from "./fixtures/seeded-game";

/**
 * The score cache across the two app bundles (browser-free, built app).
 *
 * Each bundle (the custom server, which runs the socket handlers, and the
 * Next.js route handlers) keeps its own cache of a game's scores, keyed on the
 * database's own change counters. A result written by a socket handler must
 * therefore make the HTTP leaderboard score afresh, with no message passed
 * between them. Only the built app runs the two bundles, so this is where it
 * is checked.
 */

async function connect(): Promise<Socket> {
  const socket = ioClient(E2E_BASE_URL, { forceNew: true });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("connect timeout")),
      10_000,
    );
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  return socket;
}

function ask<T = any>(socket: Socket, event: string, payload: unknown) {
  return new Promise<T>((resolve) => socket.emit(event, payload, resolve));
}

test.describe("Results cache across the two bundles", () => {
  test("a ruling made over the socket is in the next HTTP leaderboard, and its ETag moves", async ({
    request,
  }) => {
    // Seeded by another process: its writes reach the server through another
    // connection to the same file.
    const game = await seedGame({
      scoring: "MP",
      tables: 3,
      rounds: 3,
      boardsPerRound: 2,
      play: "all",
    });
    const url = `/api/games/${game.gameId}/leaderboard`;

    const first = await request.get(url);
    expect(first.status()).toBe(200);
    const etag = first.headers()["etag"];
    const before = (await first.json()).result;
    expect(before.leaderboard).not.toBeNull();

    // Unchanged: the route answers 304 from its own cache.
    const again = await request.get(url, {
      headers: { "if-none-match": etag },
    });
    expect(again.status()).toBe(304);

    // The director changes a result over the socket (the server bundle), to
    // one that moves the table from the top of the board to the bottom, so the
    // matchpoints really change. (A ruling that keeps the board's order, say a
    // bigger score for the table already on top, leaves the standings as they
    // were, and then a 304 is the right answer.)
    const device = await connect();
    try {
      await ask(device, "game:join", { gameId: game.gameId });
      const told = new Promise<unknown>((resolve) =>
        device.once("game:changed", resolve),
      );
      const ruled = await ask(device, "traveller:overrideResult", {
        gameId: game.gameId,
        directorToken: game.directorToken,
        section: "A",
        roundNumber: 1,
        tableNumber: 1,
        boardNumber: 1,
        result: "7NTN-7",
      });
      expect(ruled).toEqual({ success: true, data: null });
      // The device is told (no state in the message, only what changed and
      // the ruled board's section)...
      expect(await told).toEqual({
        gameId: game.gameId,
        topics: ["results"],
        sections: ["A"],
      });

      // ...and the route bundle scores afresh: a new body and a new ETag.
      const after = await request.get(url, {
        headers: { "if-none-match": etag },
      });
      expect(after.status()).toBe(200);
      expect(after.headers()["etag"]).not.toBe(etag);
      const changed = (await after.json()).result;
      expect(changed).not.toEqual(before);
    } finally {
      device.disconnect();
      await request.delete(`/api/games/${game.gameId}/delete`, {
        headers: { "x-director-token": game.directorToken },
      });
    }
  });
});
