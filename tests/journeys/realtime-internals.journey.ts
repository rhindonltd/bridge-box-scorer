import { test, expect } from "@playwright/test";
import { E2E_BASE_URL } from "../e2e-env";
import { io as ioClient, Socket } from "socket.io-client";

import { deleteGame } from "../fixtures/delete-game";
import { confirmBoardPassOut } from "../fixtures/play";
import { closeSeatDevices, setUpStartedTwoTableGame } from "./support";

/**
 * Real-time internals journey (direct socket client, no browser page).
 *
 * Asserts the room-join contract that the data-flow design depends on:
 *
 *   - `game:join` is a DUMB room-join. Joining a game must NOT replay any
 *     state: nothing (no `game:changed`) is pushed as a side effect of
 *     joining, even when results already exist.
 *   - The current state comes from HTTP (`GET .../leaderboard`), which is the
 *     source of truth; the socket only says when to ask again.
 *
 * The client side (`useLiveGameData`: a notification, then a read over HTTP)
 * has no server-observable behaviour of its own; it is unit-tested at
 * `src/hooks/use-live-game-data.test.tsx`. Its live effect is exercised end to
 * end by the seating-detail, leaderboard and traveller journeys, so it is not
 * re-driven here.
 */

const SERVER = E2E_BASE_URL;

/** Connect a raw socket.io client and resolve once connected. */
async function connect(): Promise<Socket> {
  const socket = ioClient(SERVER, { forceNew: true });
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("connect timeout")), 10_000);
    socket.on("connect", () => {
      clearTimeout(t);
      resolve();
    });
  });
  return socket;
}

test.describe("Real-time internals: game:join does not replay feature state", () => {
  test("joining pushes no state; the state is read over HTTP", async ({
    browser,
  }) => {
    test.setTimeout(90_000);

    // A started game with one confirmed board, so a leaderboard snapshot
    // genuinely exists to (not) be replayed on join.
    const { directorPage, gameId, seats } = await setUpStartedTwoTableGame(
      browser,
      `Realtime Join ${Date.now()}`,
      { recordOpeningLead: false },
    );
    const nsPage = seats["A1NS"];
    const ewPage = seats["A1EW"];

    let socket: Socket | null = null;
    try {
      await confirmBoardPassOut(nsPage, ewPage, gameId, 1, 1);

      socket = await connect();

      // Record any feature-state pushes that arrive as a side effect of
      // joining. None should. `games:changed` goes to every connected device
      // whenever any game is created or deleted (other tests run alongside),
      // so it is not a reply to this join and is left out.
      const pushed: string[] = [];
      socket.onAny((event: string) => {
        if (event !== "games:changed") pushed.push(event);
      });
      // Join the game room. The ack fires, proving the join succeeded — but it
      // carries no feature state.
      const joinAck = await new Promise<{ success: boolean }>((resolve) => {
        socket!.emit("game:join", { gameId }, resolve);
      });
      expect(joinAck.success).toBe(true);

      // Give the server a window to (wrongly) emit any replay. Nothing should
      // arrive purely from joining.
      await new Promise((r) => setTimeout(r, 1500));
      expect(pushed).toEqual([]);

      // The state is read over HTTP, not pushed.
      const res = await directorPage.request.get(
        `/api/games/${gameId}/leaderboard`,
      );
      expect(res.ok()).toBe(true);
      expect((await res.json()).result.leaderboard).not.toBeNull();
    } finally {
      if (socket) socket.disconnect();
      await deleteGame(directorPage, gameId);
      await directorPage.context().close();
      await closeSeatDevices(seats);
    }
  });
});
