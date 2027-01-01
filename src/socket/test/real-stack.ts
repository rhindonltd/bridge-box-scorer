/**
 * A started game on real SQLite behind the real Socket.IO server.
 *
 * Unlike `createSocketTestServer` (which registers whichever handlers a test
 * names, usually over mocked queries), this starts the production
 * `startSocketServer`, so every handler is registered exactly as it is on the
 * appliance, and it runs them against real databases. Use it where a test is
 * about what devices see: rooms, broadcasts, reconnects and two devices acting
 * at once.
 *
 * Importing it points the databases at a temp directory (see
 * `@/db/test/route-fixture`). A test file using it must be a `*.test.ts` file
 * (not `*.dom.test.ts`), so it runs in the node environment.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { and, asc, eq } from "drizzle-orm";
import { io as Client, type Socket as ClientSocket } from "socket.io-client";
import type { Server } from "socket.io";
import {
  apiRequest,
  createTestGame,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";
import * as playStateRoute from "@/app/api/games/[gameId]/play-state/[seat]/route";
import type { ResolvedPlayState } from "@/modules/play-flow";
import { requireGameDb } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import { boardSubmissions } from "@/db/games/tables/submissions";
import { SocketEvents } from "@/socket/socket-events";
import { closeSocketServer, startSocketServer } from "@/socket/websocket";
import { emitWithAck } from "./socket-helpers";

/** One board at one table in one round, and the two pairs playing it. */
interface BoardRef {
  section: string;
  roundNumber: number;
  tableNumber: number;
  boardNumber: number;
  /** The seat (and pair id) sitting North-South, e.g. "A1NS". */
  ns: string;
  /** The seat (and pair id) sitting East-West. */
  ew: string;
}

export interface RealStack {
  gameId: string;
  directorToken: string;
  /** Each seat's player token. */
  tokens: Record<string, string>;
  io: Server;
  /**
   * The session's boards grouped by table and round, each group in board
   * order. A table holds one pending entry per side per round, so tests that
   * need independent tables take a different group each.
   */
  groups: BoardRef[][];
  /** A new client connected to the server (disconnected by `stop`). */
  connect(): Promise<ClientSocket>;
  /** A pair's result entry, sent with that seat's own token. */
  submit(
    client: ClientSocket,
    seat: string,
    board: BoardRef,
    result: string,
    token?: string,
  ): Promise<{ success: boolean; error?: string }>;
  /** The director's override of a board. */
  override(
    client: ClientSocket,
    board: BoardRef,
    result: string,
  ): Promise<{ success: boolean; error?: string }>;
  /** What the games database holds for a board right now. */
  boardState(board: BoardRef): Promise<{
    status: string | null;
    confirmedResult: string | null;
    directorOverrideResult: string | null;
  }>;
  /** The pending (unconfirmed) entries at a board's table and round. */
  pendingEntries(
    board: BoardRef,
  ): Promise<{ side: string; result: string | null }[]>;
  /**
   * A seat's play state as its device reads it: through the real HTTP route,
   * with the seat's own token.
   */
  playState(seat: string): Promise<ResolvedPlayState>;
  stop(): Promise<void>;
}

/**
 * `options` are passed to `startTestGame`: another movement (a Swiss event)
 * and work to do before the start (configuring a timer). The socket server is
 * running before the game starts, so the start promotes configured timers as
 * it does on the appliance. With `started: false` the game is only created
 * (section A, 4 tables, nobody seated): it has no boards and no seat tokens.
 */
export async function startRealStack(
  options: Parameters<typeof startTestGame>[1] & { started?: boolean } = {},
): Promise<RealStack> {
  const httpServer = createServer();
  const io = startSocketServer(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address() as AddressInfo;

  const { started = true, ...startOptions } = options;
  const game = started
    ? await startTestGame({}, startOptions)
    : { ...(await createTestGame()), tokens: {} as Record<string, string> };
  const { gameId, directorToken, tokens } = game;

  const db = requireGameDb(gameId);
  const rows = await db
    .select()
    .from(boards)
    .orderBy(
      asc(boards.roundNumber),
      asc(boards.tableNumber),
      asc(boards.boardNumber),
    );
  const groups: BoardRef[][] = [];
  for (const row of rows) {
    const ref: BoardRef = {
      section: row.section,
      roundNumber: row.roundNumber,
      tableNumber: row.tableNumber,
      boardNumber: row.boardNumber,
      ns: row.ns,
      ew: row.ew,
    };
    const last = groups[groups.length - 1]?.[0];
    if (
      last &&
      last.roundNumber === ref.roundNumber &&
      last.tableNumber === ref.tableNumber
    ) {
      groups[groups.length - 1].push(ref);
    } else {
      groups.push([ref]);
    }
  }

  const clients: ClientSocket[] = [];
  const at = (b: BoardRef) => ({
    section: b.section,
    roundNumber: b.roundNumber,
    tableNumber: b.tableNumber,
    boardNumber: b.boardNumber,
  });

  return {
    gameId,
    directorToken,
    tokens,
    io,
    groups,

    async connect() {
      const client = Client(`http://localhost:${port}`, {
        forceNew: true,
        transports: ["websocket"],
      });
      clients.push(client);
      await new Promise<void>((resolve, reject) => {
        client.on("connect", resolve);
        client.on("connect_error", reject);
      });
      return client;
    },

    submit(client, seat, board, result, token = tokens[seat]) {
      return emitWithAck(client, SocketEvents.SUBMIT_RESULT, {
        gameId,
        seat,
        token,
        ...at(board),
        result,
      });
    },

    override(client, board, result) {
      return emitWithAck(client, SocketEvents.OVERRIDE_RESULT_TRAVELLER, {
        gameId,
        directorToken,
        ...at(board),
        result,
      });
    },

    async boardState(board) {
      const [row] = await db
        .select({
          status: boards.status,
          confirmedResult: boards.confirmedResult,
          directorOverrideResult: boards.directorOverrideResult,
        })
        .from(boards)
        .where(
          and(
            eq(boards.section, board.section),
            eq(boards.roundNumber, board.roundNumber),
            eq(boards.tableNumber, board.tableNumber),
            eq(boards.boardNumber, board.boardNumber),
          ),
        );
      return row;
    },

    pendingEntries(board) {
      return db
        .select({
          side: boardSubmissions.side,
          result: boardSubmissions.result,
        })
        .from(boardSubmissions)
        .where(
          and(
            eq(boardSubmissions.section, board.section),
            eq(boardSubmissions.roundNumber, board.roundNumber),
            eq(boardSubmissions.tableNumber, board.tableNumber),
          ),
        )
        .orderBy(asc(boardSubmissions.side));
    },

    async playState(seat) {
      const res = await playStateRoute.GET(
        apiRequest(`/api/games/${gameId}/play-state/${seat}`, {
          headers: { "x-player-token": tokens[seat] },
        }),
        routeParams({ gameId, seat }),
      );
      const body = (await res.json()) as { result: ResolvedPlayState };
      return body.result;
    },

    async stop() {
      for (const client of clients) client.disconnect();
      await closeSocketServer();
    },
  };
}
