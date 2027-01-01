// @vitest-environment node
/**
 * What each kind of change tells devices, on the real stack: the production
 * Socket.IO server with every handler, real SQLite, and the HTTP routes in the
 * same process.
 *
 * `game-changed.int.test.ts` covers the results screens' side (who is told,
 * when, and what does not notify). This file covers what Task 8 added:
 * - the topic each change names, and the sections it names (a result at one
 *   table names its section; a change that may touch any section names none);
 * - the lobby's notification (`games:changed`) reaching a device in no room;
 * - post-commit order: a device that reads on arrival sees the change (the
 *   seating, a clash in its play state, a deleted game);
 * - a seat that misses a confirmation while disconnected reads it on
 *   reconnect and moves on, through the same `followServer` rule its screen
 *   uses.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiRequest, routeParams } from "@/db/test/route-fixture";
import { startRealStack, type RealStack } from "@/socket/test/real-stack";
import {
  emitWithAck,
  recordEvents,
  sleep,
  waitForEvent,
} from "@/socket/test/socket-helpers";
import { SocketEvents, type GameChanged } from "@/socket/socket-events";
import { followServer, playStateFromResolved } from "@/modules/play-flow";

type Device = Awaited<ReturnType<RealStack["connect"]>>;

/** Enough time for a handler to finish and its notification to arrive. */
const SETTLE_MS = 120;

describe("what each change tells devices (real stack)", () => {
  let stack: RealStack;
  let ns: Device;
  let ew: Device;
  let director: Device;
  let watcher: Device;
  let lobby: Device;
  let heard: ReturnType<typeof recordEvents>;
  let lobbyHeard: ReturnType<typeof recordEvents>;

  beforeAll(async () => {
    stack = await startRealStack();
    [ns, ew, director, watcher, lobby] = await Promise.all([
      stack.connect(),
      stack.connect(),
      stack.connect(),
      stack.connect(),
      stack.connect(),
    ]);
    await emitWithAck(watcher, SocketEvents.JOIN_GAME, {
      gameId: stack.gameId,
    });
    heard = recordEvents(watcher, [SocketEvents.GAME_CHANGED]);
    // The lobby device joins no game room.
    lobbyHeard = recordEvents(lobby, [
      SocketEvents.GAMES_CHANGED,
      SocketEvents.GAME_CHANGED,
    ]);
  });

  afterAll(() => stack.stop());

  /** The game notifications the watcher gets while `act` runs. */
  async function noticesFrom(act: () => Promise<unknown>) {
    const before = heard.seen.length;
    await act();
    await sleep(SETTLE_MS);
    return heard.seen.slice(before).map((s) => s.payload as GameChanged);
  }

  const table = (i: number) => stack.groups[i][0];

  describe("a result at one table names its section", () => {
    it("a confirmation: results, for section A", async () => {
      const board = table(0);
      expect(
        await noticesFrom(async () => {
          await stack.submit(ns, board.ns, board, "3NTN=");
          await stack.submit(ew, board.ew, board, "3NTN=");
        }),
      ).toEqual([
        { gameId: stack.gameId, topics: ["results"], sections: ["A"] },
      ]);
    });

    it("a ruling that settles a board: results, for its section", async () => {
      expect(
        await noticesFrom(() => stack.override(director, table(1), "4SN=")),
      ).toEqual([
        { gameId: stack.gameId, topics: ["results"], sections: ["A"] },
      ]);
    });

    it("a match-level ruling, whose sections are not recorded: results, game-wide", async () => {
      const board = table(2);
      const notices = await noticesFrom(() =>
        emitWithAck(director, SocketEvents.VOID_PAIRS_MATCH_TRAVELLER, {
          gameId: stack.gameId,
          directorToken: stack.directorToken,
          section: board.section,
          roundNumber: board.roundNumber,
          tableNumber: board.tableNumber,
          boardNumber: board.boardNumber,
          cause: "NEITHER",
        }),
      );
      expect(notices).toEqual([{ gameId: stack.gameId, topics: ["results"] }]);
    });

    it("hands entered, which every section's boards may share: results, game-wide", async () => {
      const ranks = "AKQJT98765432".split("");
      const hand = (suit: string) => ranks.map((r) => `${suit}${r}`);
      expect(
        await noticesFrom(() =>
          emitWithAck(director, SocketEvents.DEAL_OVERRIDE, {
            gameId: stack.gameId,
            directorToken: stack.directorToken,
            boardNumber: table(0).boardNumber,
            deal: { N: hand("S"), E: hand("H"), S: hand("D"), W: hand("C") },
          }),
        ),
      ).toEqual([{ gameId: stack.gameId, topics: ["results"] }]);
    });
  });

  describe("a clash tells the section's seats, after it is stored", () => {
    it("a seat that reads its play state on arrival finds the clash", async () => {
      // Round 1, table 2's second board: its first was ruled on above, so this
      // is the board the table's seats are on.
      const board = stack.groups[1][1];
      await stack.submit(ns, board.ns, board, "3NTN=");
      const readOnArrival = new Promise<
        Awaited<ReturnType<RealStack["playState"]>>
      >((resolve) =>
        watcher.once(SocketEvents.GAME_CHANGED, () =>
          resolve(stack.playState(board.ns)),
        ),
      );
      await stack.submit(ew, board.ew, board, "4SN+1");
      const read = await readOnArrival;
      expect(heard.seen.at(-1)?.payload).toEqual({
        gameId: stack.gameId,
        topics: ["entries"],
        sections: ["A"],
      });
      expect(read.phase).toMatchObject({
        kind: "round",
        position: {
          at: "mismatch",
          boardNumber: board.boardNumber,
          nsResult: "3NTN=",
          ewResult: "4SN+1",
        },
      });
    });
  });

  describe("a seat that misses a confirmation while disconnected", () => {
    it("reads it on reconnect and moves on to the board's results", async () => {
      // Its screen: waiting on the board it has just entered (round 1, table
      // 1's second board: its first was confirmed above).
      const board = stack.groups[0][1];
      await stack.submit(ns, board.ns, board, "2SE=");
      const before = await stack.playState(board.ns);
      const waiting = playStateFromResolved(before);
      expect(waiting).toMatchObject({ state: "waiting" });

      // It drops off; the other pair confirms; nothing is replayed.
      const device = await stack.connect();
      const got = recordEvents(device, [SocketEvents.GAME_CHANGED]);
      await emitWithAck(device, SocketEvents.JOIN_GAME, {
        gameId: stack.gameId,
      });
      device.disconnect();
      await stack.submit(ew, board.ew, board, "2SE=");
      await sleep(SETTLE_MS);
      device.connect();
      await waitForEvent(device, SocketEvents.CONNECT).catch(() => undefined);
      await sleep(SETTLE_MS);
      expect(got.seen).toEqual([]);

      // What the client does on reconnect: rejoin, then read.
      await emitWithAck(device, SocketEvents.JOIN_GAME, {
        gameId: stack.gameId,
      });
      const after = await stack.playState(board.ns);
      expect(followServer(waiting, after)).toEqual({
        state: "boardResults",
        roundIndex: (waiting as { roundIndex: number }).roundIndex,
        boardIndex: (waiting as { boardIndex: number }).boardIndex,
      });
      device.disconnect();
    });
  });

  describe("the seating", () => {
    it("a standing change: participants and results, game-wide, read on arrival", async () => {
      const { GET } =
        await import("@/app/api/games/[gameId]/participants/route");
      const readOnArrival = new Promise<{
        pairs: { initialSeat: string; standing?: string }[];
      }>((resolve) =>
        watcher.once(SocketEvents.GAME_CHANGED, async () => {
          const res = await GET(
            apiRequest(`/api/games/${stack.gameId}/participants`),
            routeParams({ gameId: stack.gameId }),
          );
          resolve((await res.json()).result);
        }),
      );
      const ack = await emitWithAck(
        director,
        SocketEvents.SET_PARTICIPANT_STANDING,
        {
          gameId: stack.gameId,
          directorToken: stack.directorToken,
          seat: "A2NS",
          change: { standing: "WITHOUT_STANDING" },
        },
      );
      expect(ack).toMatchObject({ success: true });
      const { pairs } = await readOnArrival;
      expect(heard.seen.at(-1)?.payload).toEqual({
        gameId: stack.gameId,
        topics: ["participants", "results"],
      });
      expect(pairs.find((p) => p.initialSeat === "A2NS")?.standing).toBe(
        "WITHOUT_STANDING",
      );
    });

    it("a pair withdrawing: its schedule, the seating and the results, game-wide", async () => {
      expect(
        await noticesFrom(() =>
          emitWithAck(ew, SocketEvents.WITHDRAW_PAIR, {
            gameId: stack.gameId,
            seat: "A3EW",
            token: stack.tokens.A3EW,
          }),
        ),
      ).toEqual([
        {
          gameId: stack.gameId,
          topics: ["schedule", "participants", "results"],
        },
      ]);
    });
  });

  describe("the game's setup and the lobby", () => {
    it("a settings change: game and results, to the room only", async () => {
      const { PATCH } = await import("@/app/api/games/[gameId]/route");
      const lobbyBefore = lobbyHeard.seen.length;
      expect(
        await noticesFrom(async () => {
          const res = await PATCH(
            apiRequest(`/api/games/${stack.gameId}`, {
              method: "PATCH",
              headers: { "x-director-token": stack.directorToken },
              body: { eventName: "Renamed" },
            }),
            routeParams({ gameId: stack.gameId }),
          );
          expect(res.status).toBe(200);
        }),
      ).toEqual([{ gameId: stack.gameId, topics: ["game", "results"] }]);
      // The lobby hears nothing: the list of games did not change.
      expect(lobbyHeard.seen.slice(lobbyBefore)).toEqual([]);
    });

    it("a new game reaches a lobby in no room, with nothing attached", async () => {
      const { POST } = await import("@/app/api/games/route");
      const lobbyBefore = lobbyHeard.seen.length;
      const res = await POST(
        apiRequest("/api/games", {
          method: "POST",
          body: {
            eventName: "Lobby test",
            director: "E2E",
            gameType: "PAIRS",
            sectionName: "",
            eventDate: new Date().toISOString().slice(0, 10),
            tables: 3,
          },
        }),
      );
      expect(res.status).toBe(201);
      await sleep(SETTLE_MS);
      expect(lobbyHeard.seen.slice(lobbyBefore)).toEqual([
        { event: SocketEvents.GAMES_CHANGED, payload: undefined },
      ]);
    });

    it("a deleted game: its room and the lobby are told once it is gone", async () => {
      const { DELETE } = await import("@/app/api/games/[gameId]/delete/route");
      const { GET } = await import("@/app/api/games/[gameId]/route");
      const readOnArrival = new Promise<number>((resolve) =>
        watcher.once(SocketEvents.GAME_CHANGED, async () => {
          const res = await GET(
            apiRequest(`/api/games/${stack.gameId}`),
            routeParams({ gameId: stack.gameId }),
          );
          resolve(res.status);
        }),
      );
      const lobbyBefore = lobbyHeard.seen.length;
      const res = await DELETE(
        apiRequest(`/api/games/${stack.gameId}/delete`, {
          method: "DELETE",
          headers: { "x-director-token": stack.directorToken },
        }),
        routeParams({ gameId: stack.gameId }),
      );
      expect(res.status).toBe(200);
      expect(await readOnArrival).toBe(404);
      expect(heard.seen.at(-1)?.payload).toEqual({
        gameId: stack.gameId,
        topics: ["game"],
      });
      await sleep(SETTLE_MS);
      expect(lobbyHeard.seen.slice(lobbyBefore).map((s) => s.event)).toEqual([
        SocketEvents.GAMES_CHANGED,
      ]);
    });
  });
});
