// @vitest-environment node
/**
 * `game:changed` on the real stack: the production Socket.IO server with every
 * handler, real SQLite, and the HTTP routes run in the same process (so they
 * broadcast through the same server).
 *
 * What it pins down:
 * - Who is told: every device in the game's room, nobody else, with a payload
 *   that names what changed and carries no state.
 * - When: after the change is committed, so a device that reads over HTTP as
 *   soon as it is told sees the change.
 * - What does not tell the results screens to read again: an entry still
 *   waiting for the other pair, a clash (which tells only the section's
 *   seats), a refused or failed change, one rolled back, and a setting they do
 *   not read.
 * - The mutation paths, by socket and by HTTP.
 * - A reconnecting device: it loses the room, nothing is replayed, and it is
 *   back in step once it rejoins and reads again.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The real rule, which one test makes throw to roll a transaction back.
vi.mock("@/modules/play-flow", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/modules/play-flow")>();
  return { ...real, reconcileSubmissions: vi.fn(real.reconcileSubmissions) };
});

import { reconcileSubmissions } from "@/modules/play-flow";
import {
  apiRequest,
  createTestGame,
  routeParams,
} from "@/db/test/route-fixture";
import { startRealStack, type RealStack } from "@/socket/test/real-stack";
import { emitWithAck, recordEvents, sleep } from "@/socket/test/socket-helpers";
import { SocketEvents, type GameChanged } from "@/socket/socket-events";
import { Rooms } from "@/socket/rooms";
import type { Card, Deal, Rank } from "@/model/common";

type Device = Awaited<ReturnType<RealStack["connect"]>>;

/** A valid 52-card deal. */
function deal(): Deal {
  const ranks = "AKQJT98765432".split("") as Rank[];
  const hand = (suit: string) => ranks.map((r) => `${suit}${r}` as Card);
  return { N: hand("S"), E: hand("H"), S: hand("D"), W: hand("C") };
}

/** Enough time for a handler to finish and its broadcast to arrive. */
const SETTLE_MS = 120;

describe("game:changed on the real stack", () => {
  let stack: RealStack;
  let ns: Device;
  let ew: Device;
  let director: Device;
  let watcher: Device;
  let otherGameWatcher: Device;
  let outsider: Device;
  let otherGameId: string;
  let heard: ReturnType<typeof recordEvents>;
  let heardElsewhere: ReturnType<typeof recordEvents>;

  beforeAll(async () => {
    stack = await startRealStack();
    otherGameId = (await createTestGame({ eventName: "Other game" })).gameId;
    [ns, ew, director, watcher, otherGameWatcher, outsider] = await Promise.all(
      [
        stack.connect(),
        stack.connect(),
        stack.connect(),
        stack.connect(),
        stack.connect(),
        stack.connect(),
      ],
    );
    await emitWithAck(watcher, SocketEvents.JOIN_GAME, {
      gameId: stack.gameId,
    });
    await emitWithAck(otherGameWatcher, SocketEvents.JOIN_GAME, {
      gameId: otherGameId,
    });
    heard = recordEvents(watcher, [SocketEvents.GAME_CHANGED]);
    heardElsewhere = recordEvents(otherGameWatcher, [
      SocketEvents.GAME_CHANGED,
    ]);
    recordEvents(outsider, [SocketEvents.GAME_CHANGED]);
  });

  afterAll(() => stack.stop());

  /** The notifications the game's watcher gets while `act` runs. */
  async function payloadsFrom(act: () => Promise<unknown>) {
    const before = heard.seen.length;
    await act();
    await sleep(SETTLE_MS);
    return heard.seen.slice(before).map((s) => s.payload as GameChanged);
  }
  /**
   * How many notifications the game's watcher gets while `act` runs that tell
   * the results screens to read again (topic `results`).
   */
  async function notificationsFrom(act: () => Promise<unknown>) {
    const payloads = await payloadsFrom(act);
    return payloads.filter((p) => p.topics.includes("results")).length;
  }

  /** Both pairs at a board's table enter the same result. */
  async function confirm(
    board: RealStack["groups"][number][number],
    result = "3NTN=",
  ) {
    await stack.submit(ns, board.ns, board, result);
    await stack.submit(ew, board.ew, board, result);
  }

  /**
   * A board still waiting for both pairs, with no entries, and not one of the
   * withdrawn pair's (earlier tests change the game; the hands test keeps the
   * last table's first board).
   */
  async function openBoard() {
    for (const group of stack.groups) {
      for (const board of group) {
        if (board === stack.groups[8][0]) continue;
        if ([board.ns, board.ew].includes("A3EW")) continue;
        const state = await stack.boardState(board);
        if (state.status !== "NOT_PLAYED" || state.directorOverrideResult)
          continue;
        if ((await stack.pendingEntries(board)).length > 0) continue;
        return board;
      }
    }
    throw new Error("no open board left");
  }

  /** The director's traveller for a board, read over HTTP as a device would. */
  async function travellerOverHttp(boardNumber: number) {
    const { GET } =
      await import("@/app/api/games/[gameId]/boards/[boardNumber]/traveller/route");
    const res = await GET(
      apiRequest(`/api/games/${stack.gameId}/boards/${boardNumber}/traveller`, {
        headers: { "x-director-token": stack.directorToken },
      }),
      routeParams({ gameId: stack.gameId, boardNumber: String(boardNumber) }),
    );
    return (await res.json()).result as {
      instances: {
        roundNumber: number;
        tableNumber: number;
        currentResult: string | null;
      }[];
    };
  }

  describe("who is told, and what", () => {
    it("tells every device in the game's room that a section's results changed, and nothing else", async () => {
      const elsewhere = heardElsewhere.count(SocketEvents.GAME_CHANGED);
      const board = stack.groups[0][0];

      expect(await payloadsFrom(() => confirm(board))).toEqual([
        { gameId: stack.gameId, topics: ["results"], sections: ["A"] },
      ]);
      expect(heardElsewhere.count(SocketEvents.GAME_CHANGED)).toBe(elsewhere);
    });

    it("sends no state: each payload names only the game, the topics and the sections", async () => {
      expect(heard.seen.length).toBeGreaterThan(0);
      for (const { payload } of heard.seen) {
        expect(
          Object.keys(payload as object).every((k) =>
            ["gameId", "topics", "sections"].includes(k),
          ),
        ).toBe(true);
        expect(JSON.stringify(payload).length).toBeLessThan(120);
      }
    });

    it("does not reach a device that has not joined the game", async () => {
      await notificationsFrom(() => confirm(stack.groups[1][0]));
      const outsiderRooms = [...stack.io.sockets.adapter.rooms]
        .filter(([, members]) => members.has(outsider.id!))
        .map(([room]) => room);
      expect(outsiderRooms).not.toContain(Rooms.game(stack.gameId));
    });
  });

  describe("when it is sent", () => {
    it("only after the change is committed: a read over HTTP on arrival sees it", async () => {
      const board = stack.groups[2][0];
      const readOnArrival = new Promise<
        Awaited<ReturnType<typeof travellerOverHttp>>
      >((resolve) =>
        watcher.once(SocketEvents.GAME_CHANGED, () =>
          resolve(travellerOverHttp(board.boardNumber)),
        ),
      );

      await confirm(board, "4SN+1");

      const traveller = await readOnArrival;
      const line = traveller.instances.find(
        (i) =>
          i.roundNumber === board.roundNumber &&
          i.tableNumber === board.tableNumber,
      );
      expect(line?.currentResult).toBe("4SN+1");
    });
  });

  describe("is not sent when nothing the results screens read has changed", () => {
    it("for an entry still waiting for the other pair", async () => {
      const board = stack.groups[3][0];
      expect(
        await notificationsFrom(() =>
          stack.submit(ns, board.ns, board, "3NTN="),
        ),
      ).toBe(0);
    });

    it("for a clash between the two entries, which tells only the section's seats", async () => {
      const board = stack.groups[3][0];
      expect(
        await payloadsFrom(() => stack.submit(ew, board.ew, board, "4HS=")),
      ).toEqual([
        { gameId: stack.gameId, topics: ["entries"], sections: ["A"] },
      ]);
    });

    it("for an entry sent with the wrong token", async () => {
      const board = stack.groups[4][0];
      expect(
        await notificationsFrom(() =>
          stack.submit(ns, board.ns, board, "3NTN=", "not-the-token"),
        ),
      ).toBe(0);
    });

    it("for an entry for a board that already has its result", async () => {
      const board = stack.groups[0][0];
      const ack = { value: undefined as unknown };
      expect(
        await notificationsFrom(async () => {
          ack.value = await stack.submit(ns, board.ns, board, "3NTN=");
        }),
      ).toBe(0);
      expect(ack.value).toMatchObject({ success: false });
    });

    it("for a director ruling sent with the wrong token", async () => {
      const board = stack.groups[4][0];
      expect(
        await notificationsFrom(() =>
          emitWithAck(director, SocketEvents.OVERRIDE_RESULT_TRAVELLER, {
            gameId: stack.gameId,
            directorToken: "not-the-director",
            section: board.section,
            roundNumber: board.roundNumber,
            tableNumber: board.tableNumber,
            boardNumber: board.boardNumber,
            result: "4SN=",
          }),
        ),
      ).toBe(0);
    });

    it("for a director ruling that fails (a board that does not exist)", async () => {
      const ack = { value: undefined as unknown };
      expect(
        await notificationsFrom(async () => {
          ack.value = await stack.override(
            director,
            { ...stack.groups[4][0], boardNumber: 999 },
            "4SN=",
          );
        }),
      ).toBe(0);
      expect(ack.value).toMatchObject({ success: false });
    });

    it("for a change rolled back part-way", async () => {
      const board = stack.groups[4][1];
      await stack.submit(ns, board.ns, board, "2SE=");
      vi.mocked(reconcileSubmissions).mockImplementationOnce(() => {
        throw new Error("boom");
      });
      const ack = { value: undefined as unknown };

      expect(
        await notificationsFrom(async () => {
          ack.value = await stack.submit(ew, board.ew, board, "2SE=");
        }),
      ).toBe(0);
      expect(ack.value).toEqual({
        success: false,
        error: "Failed to submit result",
      });
      expect((await stack.boardState(board)).confirmedResult).toBeNull();
    });
  });

  describe("is sent for each kind of change", () => {
    const rulingAt = (board: RealStack["groups"][number][number]) => ({
      gameId: stack.gameId,
      directorToken: stack.directorToken,
      section: board.section,
      roundNumber: board.roundNumber,
      tableNumber: board.tableNumber,
      boardNumber: board.boardNumber,
    });

    it.each([
      [
        "a director's override (socket)",
        () => stack.override(director, stack.groups[5][0], "5CS-1"),
      ],
      [
        "a cancelled board (socket)",
        () =>
          emitWithAck(director, SocketEvents.CANCEL_BOARD_TRAVELLER, {
            ...rulingAt(stack.groups[5][1]),
            result: "A60/40",
          }),
      ],
      [
        "a board marked played the wrong way round (socket)",
        () =>
          emitWithAck(director, SocketEvents.SET_SEATS_SWAPPED_TRAVELLER, {
            ...rulingAt(stack.groups[0][0]),
            swapped: true,
          }),
      ],
      [
        "hands entered by a pair (socket)",
        () =>
          emitWithAck(ns, SocketEvents.DEAL_SUBMIT, {
            gameId: stack.gameId,
            seat: "A1NS",
            token: stack.tokens.A1NS,
            boardNumber: stack.groups[0][0].boardNumber,
            deal: deal(),
          }),
      ],
      [
        "hands corrected by the director (socket)",
        () =>
          emitWithAck(director, SocketEvents.DEAL_OVERRIDE, {
            gameId: stack.gameId,
            directorToken: stack.directorToken,
            boardNumber: stack.groups[0][0].boardNumber,
            deal: deal(),
          }),
      ],
      [
        "the game's combined ranking switched (HTTP)",
        async () => {
          const { PATCH } = await import("@/app/api/games/[gameId]/route");
          const res = await PATCH(
            apiRequest(`/api/games/${stack.gameId}`, {
              method: "PATCH",
              headers: { "x-director-token": stack.directorToken },
              body: { combinedRanking: false },
            }),
            routeParams({ gameId: stack.gameId }),
          );
          expect(res.status).toBe(200);
        },
      ],
      [
        "a pair withdrawing (socket, last: it ends the pair's play)",
        () =>
          emitWithAck(ew, SocketEvents.WITHDRAW_PAIR, {
            gameId: stack.gameId,
            seat: "A3EW",
            token: stack.tokens.A3EW,
          }),
      ],
    ])("%s", async (_, change) => {
      const ack = { value: undefined as unknown };
      const count = await notificationsFrom(async () => {
        ack.value = await change();
      });
      if (ack.value !== undefined) {
        expect(ack.value).toMatchObject({ success: true });
      }
      expect(count).toBeGreaterThanOrEqual(1);
    });

    it("but not to the results screens for a setting they do not read (the tournament level, HTTP)", async () => {
      const { PUT } =
        await import("@/app/api/games/[gameId]/tournament-level/route");
      expect(
        await payloadsFrom(async () => {
          const res = await PUT(
            apiRequest(`/api/games/${stack.gameId}/tournament-level`, {
              method: "PUT",
              headers: { "x-director-token": stack.directorToken },
              body: { tournamentLevel: "NATIONAL_HEAT" },
            }),
            routeParams({ gameId: stack.gameId }),
          );
          expect(res.status).toBe(200);
        }),
      ).toEqual([{ gameId: stack.gameId, topics: ["game"] }]);
    });

    it("but not for an HTTP change the route refuses (splitting a started game)", async () => {
      const { POST } =
        await import("@/app/api/games/[gameId]/sections/split/route");
      expect(
        await notificationsFrom(async () => {
          const res = await POST(
            apiRequest(`/api/games/${stack.gameId}/sections/split`, {
              method: "POST",
              headers: { "x-director-token": stack.directorToken },
              body: { section: "A", newSection: "B", fromTable: 2 },
            }),
            routeParams({ gameId: stack.gameId }),
          );
          expect(res.status).toBeGreaterThanOrEqual(400);
        }),
      ).toBe(0);
    });
  });

  describe("a device whose connection drops", () => {
    it("loses the room and is sent nothing it missed, and is back in step once it rejoins and reads", async () => {
      const device = await stack.connect();
      const got = recordEvents(device, [SocketEvents.GAME_CHANGED]);
      await emitWithAck(device, SocketEvents.JOIN_GAME, {
        gameId: stack.gameId,
      });
      const room = () =>
        stack.io.sockets.adapter.rooms.get(Rooms.game(stack.gameId))?.size ?? 0;
      const inRoom = room();

      device.disconnect();
      await vi.waitFor(() => expect(room()).toBe(inRoom - 1));

      // A result lands while it is away.
      const board = await openBoard();
      await confirm(board, "6NTN=");
      await sleep(SETTLE_MS);

      device.connect();
      await vi.waitFor(() => expect(device.connected).toBe(true));
      await sleep(SETTLE_MS);
      // A new socket, in no room, and nothing was replayed.
      expect(room()).toBe(inRoom - 1);
      expect(got.seen).toEqual([]);

      // What the client does on reconnect: rejoin, then read over HTTP.
      await emitWithAck(device, SocketEvents.JOIN_GAME, {
        gameId: stack.gameId,
      });
      const line = (await travellerOverHttp(board.boardNumber)).instances.find(
        (i) =>
          i.roundNumber === board.roundNumber &&
          i.tableNumber === board.tableNumber,
      );
      expect(line?.currentResult).toBe("6NTN=");

      // And it is told about later changes again.
      await confirm(await openBoard());
      await sleep(SETTLE_MS);
      expect(got.count(SocketEvents.GAME_CHANGED)).toBe(1);
      device.disconnect();
    });
  });

  describe("hands", () => {
    it("are never in a socket message, even once entered and the board played", async () => {
      const device = await stack.connect();
      await emitWithAck(device, SocketEvents.JOIN_GAME, {
        gameId: stack.gameId,
      });
      const everything: unknown[] = [];
      device.onAny((event, payload) => everything.push([event, payload]));

      await emitWithAck(director, SocketEvents.DEAL_OVERRIDE, {
        gameId: stack.gameId,
        directorToken: stack.directorToken,
        boardNumber: stack.groups[8][0].boardNumber,
        deal: deal(),
      });
      await confirm(stack.groups[8][0]);
      await sleep(SETTLE_MS);

      expect(everything.length).toBeGreaterThan(0);
      expect(JSON.stringify(everything)).not.toMatch(/"[SHDC][AKQJT98765432]"/);
      device.disconnect();
    });
  });
});
