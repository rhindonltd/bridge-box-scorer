// @vitest-environment node
/**
 * What a device keeps and loses when its connection drops, on the real stack:
 * the production Socket.IO server, real SQLite, every handler as on the
 * appliance.
 *
 * The facts these tests pin down (the client hooks are built on them):
 *  - The server forgets a disconnected socket's rooms, and a new connection is
 *    a new socket in no room.
 *  - Nothing is replayed on reconnect. Pushes sent while a device was away are
 *    lost, so a device catches up by asking for the current state again.
 *  - A `*:requestState` joins the feature room and acks current data, so a
 *    device that asks again is back in step and receives later pushes.
 *  - `game:join` is separate: a device is not in the game room until it says so.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startRealStack, type RealStack } from "@/socket/test/real-stack";
import { emitWithAck, recordEvents, sleep } from "@/socket/test/socket-helpers";
import { SocketEvents } from "@/socket/socket-events";
import { Rooms } from "@/socket/rooms";
import { withoutNationalIds } from "@/lib/privacy/strip-national-ids";
import { requireGameDb } from "@/db/games";
import { upsertDeals } from "@/db/games/actions/set-deal";
import type { Card, Deal, Rank } from "@/model/common";
import {
  buildLeaderboardPayload,
  buildTravellerPayload,
} from "@/socket/handlers/results/broadcast-results";

/**
 * What a client receives: the payload as it travels over the wire, JSON with
 * players' EBU numbers removed (as the server's parser does).
 */
const overTheWire = (value: unknown) =>
  JSON.parse(JSON.stringify(withoutNationalIds(value)));

describe("reconnecting devices on the real stack", () => {
  let stack: RealStack;
  let pairNs: Awaited<ReturnType<RealStack["connect"]>>;
  let pairEw: Awaited<ReturnType<RealStack["connect"]>>;

  beforeAll(async () => {
    stack = await startRealStack();
    [pairNs, pairEw] = await Promise.all([stack.connect(), stack.connect()]);
  });

  afterAll(() => stack.stop());

  const roomSize = (room: string) =>
    stack.io.sockets.adapter.rooms.get(room)?.size ?? 0;

  /** Both pairs at a board's table enter the same result. */
  async function confirm(board: RealStack["groups"][number][number]) {
    await stack.submit(pairNs, board.ns, board, "3NTN=");
    await stack.submit(pairEw, board.ew, board, "3NTN=");
    await sleep(100);
  }

  it("loses its rooms and the pushes it missed, and catches up by asking again", async () => {
    const [board1, board2, board3] = [
      stack.groups[0][0],
      stack.groups[1][0],
      stack.groups[2][0],
    ];
    const { gameId } = stack;
    const rooms = {
      game: Rooms.game(gameId),
      leaderboard: Rooms.leaderboard(gameId),
      traveller: Rooms.traveller(gameId, board1.boardNumber),
      timer: Rooms.timer(gameId, "A"),
    };
    const device = await stack.connect();
    const heard = recordEvents(device, [
      SocketEvents.BOARD_CONFIRMED,
      SocketEvents.LEADERBOARD_SYNC,
      SocketEvents.TRAVELLER_SYNC,
    ]);

    // The device opens its screens: the game room, leaderboard, a traveller
    // and the timer.
    const askAll = async () => {
      const leaderboard = await emitWithAck(
        device,
        SocketEvents.REQUEST_STATE_LEADERBOARD,
        { gameId },
      );
      const traveller = await emitWithAck(
        device,
        SocketEvents.REQUEST_STATE_TRAVELLER,
        { gameId, boardNumber: board1.boardNumber },
      );
      const timer = await emitWithAck(
        device,
        SocketEvents.REQUEST_STATE_TIMER,
        {
          gameId,
          section: "A",
        },
      );
      return { leaderboard, traveller, timer };
    };
    await emitWithAck(device, SocketEvents.JOIN_GAME, { gameId });
    const first = await askAll();

    expect(first.leaderboard.success).toBe(true);
    expect(first.traveller.success).toBe(true);
    // No timer has been set up for the section: a success with no snapshot.
    expect(first.timer).toEqual({ success: true, data: null });
    for (const room of Object.values(rooms)) expect(roomSize(room)).toBe(1);

    // The connection drops. The server forgets the socket and its rooms.
    const oldId = device.id;
    device.disconnect();
    await vi.waitFor(() => {
      for (const room of Object.values(rooms)) expect(roomSize(room)).toBe(0);
    });

    // A result is confirmed while the device is away.
    await confirm(board1);
    expect(heard.seen).toEqual([]);

    // The device reconnects. It is a new socket, in no room, and the server
    // replays nothing.
    device.connect();
    await vi.waitFor(() => expect(device.connected).toBe(true));
    expect(device.id).not.toBe(oldId);
    await sleep(150);
    for (const room of Object.values(rooms)) expect(roomSize(room)).toBe(0);
    expect(heard.seen).toEqual([]);

    // Asking again returns the current state and rejoins the feature rooms.
    const db = requireGameDb(gameId);
    const second = await askAll();
    expect(second.leaderboard.data).toEqual(
      overTheWire(await buildLeaderboardPayload(db, gameId)),
    );
    // The traveller shows what the device missed. (The standings do not move
    // on a lone board: a board scored against nothing earns no matchpoints.)
    expect(second.traveller.data).not.toEqual(first.traveller.data);
    expect(second.traveller.data).toEqual(
      overTheWire(await buildTravellerPayload(db, board1.boardNumber)),
    );
    expect(
      second.traveller.data.instances.some(
        (i: { currentResult: string | null }) => i.currentResult === "3NTN=",
      ),
    ).toBe(true);
    expect(roomSize(rooms.leaderboard)).toBe(1);
    expect(roomSize(rooms.traveller)).toBe(1);
    expect(roomSize(rooms.timer)).toBe(1);
    // It has not asked to join the game room again.
    expect(roomSize(rooms.game)).toBe(0);

    // Pushes resume for what it rejoined: the leaderboard, not another board's
    // traveller and not the game room.
    await confirm(board2);
    expect(heard.count(SocketEvents.LEADERBOARD_SYNC)).toBe(1);
    expect(heard.count(SocketEvents.TRAVELLER_SYNC)).toBe(0);
    expect(heard.count(SocketEvents.BOARD_CONFIRMED)).toBe(0);
    expect(
      heard.seen.find((s) => s.event === SocketEvents.LEADERBOARD_SYNC)
        ?.payload,
    ).toEqual(overTheWire(await buildLeaderboardPayload(db, gameId)));

    // Joining the game room again restores the game-room broadcasts.
    await emitWithAck(device, SocketEvents.JOIN_GAME, { gameId });
    await confirm(board3);
    expect(heard.count(SocketEvents.BOARD_CONFIRMED)).toBe(1);

    device.disconnect();
    await vi.waitFor(() => {
      for (const room of Object.values(rooms)) expect(roomSize(room)).toBe(0);
    });
  });

  it("stops sending a feature once the device leaves its room", async () => {
    const { gameId } = stack;
    const board = stack.groups[3][0];
    const device = await stack.connect();
    const heard = recordEvents(device, [SocketEvents.LEADERBOARD_SYNC]);

    await emitWithAck(device, SocketEvents.REQUEST_STATE_LEADERBOARD, {
      gameId,
    });
    expect(roomSize(Rooms.leaderboard(gameId))).toBe(1);

    device.emit(SocketEvents.LEAVE_LEADERBOARD, { gameId });
    await vi.waitFor(() => expect(roomSize(Rooms.leaderboard(gameId))).toBe(0));
    await confirm(board);
    expect(heard.seen).toEqual([]);

    device.disconnect();
    await vi.waitFor(() => expect(device.connected).toBe(false));
  });

  it("never sends a board's hands, in the answer to a request or in a push", async () => {
    const { gameId } = stack;
    const board = stack.groups[4][0];
    const ranks = "AKQJT98765432".split("") as Rank[];
    const hand = (suit: string) => ranks.map((r) => `${suit}${r}` as Card);
    const deal: Deal = {
      N: hand("S"),
      E: hand("H"),
      S: hand("D"),
      W: hand("C"),
    };
    await upsertDeals(requireGameDb(gameId), [
      { boardNumber: board.boardNumber, deal },
    ]);
    const device = await stack.connect();
    const heard = recordEvents(device, [SocketEvents.TRAVELLER_SYNC]);

    const ack = await emitWithAck(
      device,
      SocketEvents.REQUEST_STATE_TRAVELLER,
      {
        gameId,
        boardNumber: board.boardNumber,
      },
    );
    await confirm(board);

    // Hands exist for the board, and neither message carries them.
    const everything = JSON.stringify([ack, heard.seen]);
    expect(heard.count(SocketEvents.TRAVELLER_SYNC)).toBe(1);
    expect(ack.success).toBe(true);
    expect(everything).not.toContain('"deal"');
    expect(everything).not.toMatch(/[SHDC][AKQJT98765432]"/);
    device.disconnect();
    await vi.waitFor(() => expect(device.connected).toBe(false));
  });

  it("answers a request for a game that does not exist with success and no data", async () => {
    // A missing game looks the same as "nothing yet": the client cannot tell
    // them apart. Later tasks change this; the test records today's answer.
    const device = await stack.connect();
    const missing = "0".repeat(32);
    expect(
      await emitWithAck(device, SocketEvents.REQUEST_STATE_LEADERBOARD, {
        gameId: missing,
      }),
    ).toEqual({ success: true, data: null });
    expect(
      await emitWithAck(device, SocketEvents.REQUEST_STATE_TRAVELLER, {
        gameId: missing,
        boardNumber: 1,
      }),
    ).toEqual({ success: true, data: null });
    device.disconnect();
  });
});
