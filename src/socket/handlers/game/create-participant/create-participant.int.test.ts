import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createServer } from "http";
import { Server, Socket } from "socket.io";
import { io as Client } from "socket.io-client";

import { SocketEvents } from "@/socket/socket-events";
import { Rooms } from "@/socket/rooms";

// ---- mock DB layer ----

vi.mock("@/db/games/queries/is-game-started", () => ({
  isGameStarted: vi.fn(async () => false),
}));
vi.mock("@/db/game-index/queries/find-game-by-id", () => ({
  findGameById: vi.fn(),
}));
vi.mock("@/db/games/actions/record-late-arrival", () => ({
  recordLateArrival: vi.fn(),
}));
vi.mock("@/db/games/actions/create-pair-with-players", () => ({
  createPairWithPlayers: vi.fn(),
}));

vi.mock("@/db/games/queries/find-pairs", () => ({
  findPairs: vi.fn(),
}));

vi.mock("@/db/games/queries/find-sections", () => ({
  findSections: vi.fn(),
}));

vi.mock("@/db/games", () => ({
  getDb: vi.fn(),
}));

vi.mock("@/db/system/queries/find-login-session", () => ({
  findLoginSession: vi.fn(),
}));

import { createPairWithPlayers } from "@/db/games/actions/create-pair-with-players";
import { findPairs } from "@/db/games/queries/find-pairs";
import { findSections } from "@/db/games/queries/find-sections";
import { getDb } from "@/db/games";
import { findLoginSession } from "@/db/system/queries/find-login-session";
import { registerCreateParticipantHandler } from "./create-participant";

describe("registerCreateParticipantHandler (integration)", () => {
  let httpServer: ReturnType<typeof createServer>;
  let io: Server;
  let client: ReturnType<typeof Client>;

  beforeEach(async () => {
    vi.clearAllMocks();

    vi.mocked(getDb).mockResolvedValue({} as any);

    // A valid layout by default so seat A1NS passes the range guard; a test
    // that needs an out-of-range seat overrides this.
    vi.mocked(findSections).mockResolvedValue([
      {
        section: "A",
        label: "A",
        tables: 4,
        selectedMovement: null,
        ordinal: 0,
      },
    ] as any);

    // Mock findLoginSession to validate the test director token
    vi.mocked(findLoginSession).mockReturnValue({
      token: "test-token",
      role: "DIRECTOR",
      gameId: "game-1",
    } as any);

    httpServer = createServer();
    io = new Server(httpServer, { cors: { origin: "*" } });

    io.on("connection", (socket: Socket) => {
      socket.on("join", (room: string) => socket.join(room));
      registerCreateParticipantHandler(socket, io);
    });

    await new Promise<void>((resolve) => httpServer.listen(() => resolve()));

    const { port } = httpServer.address() as { port: number };
    client = Client(`http://localhost:${port}`);
    await new Promise<void>((resolve) => client.on("connect", () => resolve()));
  });

  afterEach(async () => {
    client.disconnect();
    await new Promise<void>((resolve) => io.close(() => resolve()));
  });

  it("creates a PAIR participant and emits PARTICIPANTS", async () => {
    vi.mocked(createPairWithPlayers).mockResolvedValue({ ok: true });
    vi.mocked(findPairs).mockResolvedValue([
      {
        type: "PAIR",
        initialSeat: "A1NS",
        player1: {
          id: 10,
          firstName: "Alice",
          lastName: "Smith",
          nationalId: null,
        },
        player2: {
          id: 11,
          firstName: "Bob",
          lastName: "Jones",
          nationalId: null,
        },
      },
    ] as any);

    // Subscribe to the room so the broadcast reaches this client
    client.emit("join", Rooms.game("game-1"));
    await vi.waitFor(() =>
      expect(io.sockets.adapter.rooms.get(Rooms.game("game-1"))?.size).toBe(1),
    );

    const participantsEvent = new Promise<any>((resolve) =>
      client.on(SocketEvents.PARTICIPANTS, resolve),
    );

    const response = await new Promise<any>((resolve) => {
      client.emit(
        SocketEvents.CREATE_PARTICIPANT,
        {
          gameId: "game-1",
          directorToken: "test-token",
          newParticipant: {
            type: "PAIR",
            initialSeat: "A1NS",
            player1: { firstName: "Alice", lastName: "Smith" },
            player2: { firstName: "Bob", lastName: "Jones" },
          },
        },
        resolve,
      );
    });

    expect(response).toMatchObject({
      success: true,
      data: { key: expect.any(String) },
    });

    const event = await participantsEvent;
    expect(event.participants).toEqual([
      expect.objectContaining({ type: "PAIR" }),
    ]);
  });

  it("rejects a seat outside the section's current table range", async () => {
    // Section A now has 4 tables (e.g. after a split), so A5NS is a ghost seat.
    vi.mocked(findSections).mockResolvedValue([
      {
        section: "A",
        label: "A",
        tables: 4,
        selectedMovement: null,
        ordinal: 0,
      },
    ] as any);

    const response = await new Promise<any>((resolve) => {
      client.emit(
        SocketEvents.CREATE_PARTICIPANT,
        {
          gameId: "game-1",
          directorToken: "test-token",
          newParticipant: {
            type: "PAIR",
            initialSeat: "A5NS",
            player1: { firstName: "Alice", lastName: "Smith" },
            player2: { firstName: "Bob", lastName: "Jones" },
          },
        },
        resolve,
      );
    });

    expect(response).toMatchObject({ success: false });
    expect(response.error).toMatch(/reorganised|no longer available/i);
    // The ghost pair is never written.
    expect(createPairWithPlayers).not.toHaveBeenCalled();
  });

  it("returns success: false when creating the pair throws", async () => {
    vi.mocked(createPairWithPlayers).mockRejectedValue(new Error("db error"));

    const response = await new Promise<any>((resolve) => {
      client.emit(
        SocketEvents.CREATE_PARTICIPANT,
        {
          gameId: "game-1",
          directorToken: "test-token",
          newParticipant: {
            type: "PAIR",
            initialSeat: "A1NS",
            player1: { firstName: "X", lastName: "Y" },
            player2: { firstName: "A", lastName: "B" },
          },
        },
        resolve,
      );
    });

    expect(response).toMatchObject({ success: false });
  });

  it("returns success: false with the db-missing error when getDb resolves null", async () => {
    // getDb resolves null, so creation never runs.
    vi.mocked(getDb).mockResolvedValue(null as any);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await new Promise<any>((resolve) => {
      client.emit(
        SocketEvents.CREATE_PARTICIPANT,
        {
          gameId: "game-1",
          directorToken: "test-token",
          newParticipant: {
            type: "PAIR",
            initialSeat: "A1NS",
            player1: { firstName: "X", lastName: "Y" },
            player2: { firstName: "A", lastName: "B" },
          },
        },
        resolve,
      );
    });

    // Infra failures are no longer leaked to the client; the wrapper acks a
    // generic error and logs the detail server-side.
    expect(response).toMatchObject({
      success: false,
      error: "Internal error",
    });
    errSpy.mockRestore();
  });

  it("maps an unexpected rejection to a generic internal error", async () => {
    vi.mocked(createPairWithPlayers).mockRejectedValue("boom");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await new Promise<any>((resolve) => {
      client.emit(
        SocketEvents.CREATE_PARTICIPANT,
        {
          gameId: "game-1",
          directorToken: "test-token",
          newParticipant: {
            type: "PAIR",
            initialSeat: "A1NS",
            player1: { firstName: "X", lastName: "Y" },
            player2: { firstName: "A", lastName: "B" },
          },
        },
        resolve,
      );
    });

    expect(response).toMatchObject({
      success: false,
      error: "Internal error",
    });
    errSpy.mockRestore();
  });
});
