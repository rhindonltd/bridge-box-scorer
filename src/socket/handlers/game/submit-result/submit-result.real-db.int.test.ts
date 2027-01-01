// @vitest-environment node
/**
 * Result entry on the real stack: the production Socket.IO server, every
 * handler registered as on the appliance, real SQLite, real tokens. Two
 * devices (the NS pair and the EW pair at a table) enter results, with and
 * without a director ruling in between.
 *
 * The tests under "with an async boundary in the handler" make the handlers
 * of two devices (and a director's ruling) overlap on purpose: see
 * `interleave`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startRealStack, type RealStack } from "@/socket/test/real-stack";
import { recordEvents, sleep } from "@/socket/test/socket-helpers";
import { SocketEvents } from "@/socket/socket-events";
import { Rooms } from "@/socket/rooms";

/**
 * When set, the handler's last read before its transaction (which side the pair
 * plays from) waits a moment after doing its work. Every database call is
 * synchronous `better-sqlite3`, so without a wait a handler runs start to
 * finish with no other socket event in between. The wait lets two devices'
 * handlers, and a director's ruling, really overlap, which is what the handler
 * must survive: the store, the check of both entries and the confirmation are
 * one transaction (`recordResultEntry`), so the overlap cannot split them.
 *
 * Until Task 3 the wait sat inside the store and the read of both entries,
 * where it did split them and the second confirmer told every device its
 * schedule had changed.
 */
const interleave = vi.hoisted(() => ({ waitMs: 0 }));

vi.mock("@/db/games/queries/seat-side", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/db/games/queries/seat-side")>();
  return {
    ...actual,
    seatSideAtBoard: async (
      ...args: Parameters<typeof actual.seatSideAtBoard>
    ) => {
      const side = await actual.seatSideAtBoard(...args);
      if (interleave.waitMs) {
        await new Promise((r) => setTimeout(r, interleave.waitMs));
      }
      return side;
    },
  };
});

const EVENTS = [
  SocketEvents.BOARD_CONFIRMED,
  SocketEvents.BOARD_MISMATCH,
  SocketEvents.BOARD_RULED,
  SocketEvents.BOARD_RESULT_UPDATED,
  SocketEvents.SCHEDULE_CHANGED,
];

describe("submit-result on real SQLite and a real Socket.IO server", () => {
  let stack: RealStack;
  let ns: Awaited<ReturnType<RealStack["connect"]>>;
  let ew: Awaited<ReturnType<RealStack["connect"]>>;
  let director: Awaited<ReturnType<RealStack["connect"]>>;
  let watcher: Awaited<ReturnType<RealStack["connect"]>>;
  let seen: ReturnType<typeof recordEvents>;

  beforeAll(async () => {
    stack = await startRealStack();
    [ns, ew, director, watcher] = await Promise.all([
      stack.connect(),
      stack.connect(),
      stack.connect(),
      stack.connect(),
    ]);
    // Every device in the game room hears what the server broadcasts to it.
    await new Promise<void>((resolve) =>
      watcher.emit(SocketEvents.JOIN_GAME, { gameId: stack.gameId }, resolve),
    );
    seen = recordEvents(watcher, EVENTS);
  });

  afterAll(() => stack.stop());

  /** Events heard about one board since `from`. */
  const about = (
    board: { boardNumber: number; tableNumber: number },
    from = 0,
  ) =>
    seen.seen
      .slice(from)
      .filter(
        (s) =>
          s.payload.boardNumber === board.boardNumber &&
          s.payload.tableNumber === board.tableNumber,
      );

  describe("both pairs enter the same result at the same moment", () => {
    it("confirms each board exactly once, with no reschedule sent to the game", async () => {
      // Three tables at once, both sides of each, all fired together.
      const trials = stack.groups.slice(0, 3).map((g) => g[0]);
      const before = seen.seen.length;

      const acks = await Promise.all(
        trials.flatMap((board) => [
          stack.submit(ns, board.ns, board, "3NTN="),
          stack.submit(ew, board.ew, board, "3NTN="),
        ]),
      );
      expect(acks.every((a) => a.success)).toBe(true);
      await sleep(250);

      for (const board of trials) {
        const heard = about(board, before);
        expect(
          heard.filter((s) => s.event === SocketEvents.BOARD_CONFIRMED),
        ).toHaveLength(1);
        expect(
          heard.filter((s) => s.event === SocketEvents.BOARD_RESULT_UPDATED),
        ).toHaveLength(1);
        expect(await stack.boardState(board)).toMatchObject({
          status: "CONFIRMED",
          confirmedResult: "3NTN=",
        });
        expect(await stack.pendingEntries(board)).toEqual([]);
      }
      // Nothing was ruled, so nobody is told the schedule changed.
      expect(
        seen.seen
          .slice(before)
          .filter((s) => s.event === SocketEvents.SCHEDULE_CHANGED),
      ).toHaveLength(0);
    });
  });

  describe("with an async boundary in the handler", () => {
    // Not how the server behaves today: see the comment on `interleave`.
    it("still records the agreed result once and clears the entries", async () => {
      const board = stack.groups[3][0];
      const before = seen.seen.length;
      interleave.waitMs = 40;
      try {
        await Promise.all([
          stack.submit(ns, board.ns, board, "4SN+1"),
          stack.submit(ew, board.ew, board, "4SN+1"),
        ]);
        await sleep(300);
      } finally {
        interleave.waitMs = 0;
      }

      expect(await stack.boardState(board)).toMatchObject({
        status: "CONFIRMED",
        confirmedResult: "4SN+1",
      });
      expect(await stack.pendingEntries(board)).toEqual([]);
      expect(
        about(board, before).filter(
          (s) => s.event === SocketEvents.BOARD_CONFIRMED,
        ),
      ).toHaveLength(1);
    });

    // Before Task 3 the second handler confirmed from a stale read, found the
    // board already confirmed and told every device in the game to re-read its
    // schedule, as if the director had ruled. Kept as a robustness requirement.
    it("does not tell the game its schedule changed", async () => {
      const board = stack.groups[4][0];
      const before = seen.seen.length;
      interleave.waitMs = 40;
      try {
        await Promise.all([
          stack.submit(ns, board.ns, board, "4SN+1"),
          stack.submit(ew, board.ew, board, "4SN+1"),
        ]);
        await sleep(300);
      } finally {
        interleave.waitMs = 0;
      }

      expect(
        seen.seen
          .slice(before)
          .filter((s) => s.event === SocketEvents.SCHEDULE_CHANGED),
      ).toHaveLength(0);
    });
  });

  describe("entering in turn", () => {
    it("keeps one entry per side when a pair repeats or changes its entry, then confirms on agreement", async () => {
      const board = stack.groups[5][0];
      const before = seen.seen.length;

      expect((await stack.submit(ns, board.ns, board, "3NTN=")).success).toBe(
        true,
      );
      // A retry of the same entry (a lost ack, a double tap).
      expect((await stack.submit(ns, board.ns, board, "3NTN=")).success).toBe(
        true,
      );
      expect(await stack.pendingEntries(board)).toEqual([
        { side: "NS", result: "3NTN=" },
      ]);

      // The pair corrects its entry: it replaces the old one.
      await stack.submit(ns, board.ns, board, "3NTN+1");
      expect(await stack.pendingEntries(board)).toEqual([
        { side: "NS", result: "3NTN+1" },
      ]);
      expect(about(board, before)).toEqual([]);

      await stack.submit(ew, board.ew, board, "3NTN+1");
      await sleep(100);
      expect(await stack.boardState(board)).toMatchObject({
        status: "CONFIRMED",
        confirmedResult: "3NTN+1",
      });
      expect(
        about(board, before).filter(
          (s) => s.event === SocketEvents.BOARD_CONFIRMED,
        ),
      ).toHaveLength(1);

      // Once confirmed, neither side can enter it again.
      expect(await stack.submit(ns, board.ns, board, "3NTN=")).toEqual({
        success: false,
        error: "This board already has a result",
      });
      expect(await stack.pendingEntries(board)).toEqual([]);
    });
  });

  describe("entries that disagree", () => {
    it("tells the game about the clash, keeps both entries, and confirms once they agree", async () => {
      const board = stack.groups[6][0];
      const before = seen.seen.length;

      await stack.submit(ns, board.ns, board, "3NTN=");
      await stack.submit(ew, board.ew, board, "4SN+1");
      await sleep(100);

      // A clash names each side's board (`nsBoardNumber`, `ewBoardNumber`).
      const clash = seen.seen
        .slice(before)
        .filter(
          (s) =>
            s.event === SocketEvents.BOARD_MISMATCH &&
            s.payload.tableNumber === board.tableNumber &&
            s.payload.roundNumber === board.roundNumber,
        );
      expect(clash).toHaveLength(1);
      expect(clash[0].payload).toMatchObject({
        nsResult: "3NTN=",
        ewResult: "4SN+1",
      });
      expect(await stack.pendingEntries(board)).toEqual([
        { side: "EW", result: "4SN+1" },
        { side: "NS", result: "3NTN=" },
      ]);
      expect((await stack.boardState(board)).confirmedResult).toBeNull();

      await stack.submit(ew, board.ew, board, "3NTN=");
      await sleep(100);
      expect(await stack.boardState(board)).toMatchObject({
        status: "CONFIRMED",
        confirmedResult: "3NTN=",
      });
      expect(await stack.pendingEntries(board)).toEqual([]);
    });
  });

  describe("entries for different boards", () => {
    it("are a clash too, naming each side's board, and confirm nothing", async () => {
      // Table 7's second board, and its first (which a later test uses, so
      // this one leaves it unplayed and the table's entries cleared).
      const [boardB, boardA] = stack.groups[7];
      const before = seen.seen.length;

      await stack.submit(ns, boardA.ns, boardA, "2SN+1");
      await stack.submit(ew, boardB.ew, boardB, "2SN+1");
      await sleep(100);

      const clash = seen.seen
        .slice(before)
        .filter((s) => s.event === SocketEvents.BOARD_MISMATCH);
      expect(clash).toHaveLength(1);
      expect(clash[0].payload).toMatchObject({
        nsBoardNumber: boardA.boardNumber,
        ewBoardNumber: boardB.boardNumber,
      });
      expect((await stack.boardState(boardA)).confirmedResult).toBeNull();
      expect((await stack.boardState(boardB)).confirmedResult).toBeNull();

      // East-West corrects to the board North-South entered: it confirms, and
      // the table's entries are cleared.
      await stack.submit(ew, boardA.ew, boardA, "2SN+1");
      await sleep(100);
      expect((await stack.boardState(boardA)).confirmedResult).toBe("2SN+1");
      expect((await stack.boardState(boardB)).confirmedResult).toBeNull();
      expect(await stack.pendingEntries(boardB)).toEqual([]);
    });
  });

  describe("a director ruling on a board the players are entering", () => {
    it("stands, drops the pending entries, and refuses the other pair's entry", async () => {
      const board = stack.groups[7][0];
      const before = seen.seen.length;

      await stack.submit(ns, board.ns, board, "3NTN=");
      expect((await stack.override(director, board, "5CS-1")).success).toBe(
        true,
      );
      await sleep(100);

      expect(await stack.boardState(board)).toMatchObject({
        status: "OVERRIDDEN",
        directorOverrideResult: "5CS-1",
        confirmedResult: null,
      });
      expect(await stack.pendingEntries(board)).toEqual([]);
      expect(
        about(board, before).filter(
          (s) => s.event === SocketEvents.BOARD_RULED,
        ),
      ).toHaveLength(1);

      expect(await stack.submit(ew, board.ew, board, "3NTN=")).toEqual({
        success: false,
        error: "This board already has a result",
      });
      expect(
        about(board, before).filter(
          (s) => s.event === SocketEvents.BOARD_CONFIRMED,
        ),
      ).toHaveLength(0);
    });

    it("stands even when it lands between the pairs' entries and the server's check", async () => {
      // Both handlers are waiting before their transaction when the director's
      // ruling commits: each transaction then finds the board closed, so
      // neither entry is stored and the ruling stands.
      const board = stack.groups[8][0];
      const before = seen.seen.length;
      interleave.waitMs = 150;
      try {
        const entered = Promise.all([
          stack.submit(ns, board.ns, board, "3NTN="),
          stack.submit(ew, board.ew, board, "3NTN="),
        ]);
        await sleep(60);
        await stack.override(director, board, "5CS-1");
        await entered;
        await sleep(300);
      } finally {
        interleave.waitMs = 0;
      }

      expect(await stack.boardState(board)).toMatchObject({
        status: "OVERRIDDEN",
        directorOverrideResult: "5CS-1",
        confirmedResult: null,
      });
      expect(await stack.pendingEntries(board)).toEqual([]);
      expect(
        about(board, before).filter(
          (s) => s.event === SocketEvents.BOARD_CONFIRMED,
        ),
      ).toHaveLength(0);
    });

    it("stands when it lands just after the players' result was confirmed", async () => {
      // The other order: the pairs' entries commit first and confirm the
      // board; the director's override then replaces the result. The ruling is
      // what counts, and the players' agreed result stays on the row beside it.
      const board = stack.groups[2][1];
      const before = seen.seen.length;
      await Promise.all([
        stack.submit(ns, board.ns, board, "3NTN="),
        stack.submit(ew, board.ew, board, "3NTN="),
      ]);
      await sleep(50);
      expect((await stack.override(director, board, "5CS-1")).success).toBe(
        true,
      );
      await sleep(100);

      expect(await stack.boardState(board)).toMatchObject({
        status: "OVERRIDDEN",
        directorOverrideResult: "5CS-1",
        confirmedResult: "3NTN=",
      });
      expect(await stack.pendingEntries(board)).toEqual([]);
      const heard = about(board, before).map((s) => s.event);
      expect(
        heard.filter((e) => e === SocketEvents.BOARD_CONFIRMED),
      ).toHaveLength(1);
      expect(heard.filter((e) => e === SocketEvents.BOARD_RULED)).toHaveLength(
        1,
      );
      expect(heard.indexOf(SocketEvents.BOARD_CONFIRMED)).toBeLessThan(
        heard.indexOf(SocketEvents.BOARD_RULED),
      );
    });
  });

  describe("the order devices are told in", () => {
    it("clears the entries and records the result before BOARD_CONFIRMED is sent", async () => {
      // A device that re-reads the board or the table's entries as soon as it
      // hears BOARD_CONFIRMED must find them settled. Before Task 3 the event
      // went out first and the entries were deleted after it.
      const board = stack.groups[4][1];
      const listener = await stack.connect();
      await new Promise<void>((resolve) =>
        listener.emit(
          SocketEvents.JOIN_GAME,
          { gameId: stack.gameId },
          resolve,
        ),
      );
      const seenOnEvent = new Promise<{
        entries: unknown[];
        state: { status: string | null; confirmedResult: string | null };
      }>((resolve) => {
        listener.once(SocketEvents.BOARD_CONFIRMED, async () => {
          resolve({
            entries: await stack.pendingEntries(board),
            state: await stack.boardState(board),
          });
        });
      });

      await stack.submit(ns, board.ns, board, "2SE=");
      await stack.submit(ew, board.ew, board, "2SE=");

      const { entries, state } = await seenOnEvent;
      listener.disconnect();
      await vi.waitFor(() =>
        expect(
          stack.io.sockets.adapter.rooms.get(Rooms.game(stack.gameId))?.size,
        ).toBe(1),
      );
      expect(entries).toEqual([]);
      expect(state).toMatchObject({
        status: "CONFIRMED",
        confirmedResult: "2SE=",
      });
    });
  });

  describe("authorisation", () => {
    it("stores nothing for an entry sent with the wrong token", async () => {
      const board = stack.groups[0][1];
      const ack = await stack.submit(
        ns,
        board.ns,
        board,
        "3NTN=",
        "not-the-token",
      );
      expect(ack.success).toBe(false);
      expect(await stack.pendingEntries(board)).toEqual([]);
    });
  });

  describe("who is told", () => {
    it("reaches only devices in the game's room", async () => {
      const outsider = await stack.connect();
      const heardOutside = recordEvents(outsider, EVENTS);
      const board = stack.groups[1][1];

      await stack.submit(ns, board.ns, board, "3NTN=");
      await stack.submit(ew, board.ew, board, "3NTN=");
      await sleep(100);

      expect(
        about(board).filter((s) => s.event === SocketEvents.BOARD_CONFIRMED),
      ).toHaveLength(1);
      expect(heardOutside.seen).toEqual([]);
      expect(
        stack.io.sockets.adapter.rooms.get(Rooms.game(stack.gameId))?.size,
      ).toBe(1);
    });
  });
});
