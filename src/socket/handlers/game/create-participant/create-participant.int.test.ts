/**
 * A director seating a pair before the start, on the real stack: the
 * production socket server, the real director check and the game's real
 * database. The pair write is wrapped, not replaced, so a test can make it
 * fail once.
 */
import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock(
  "@/db/games/actions/create-pair-with-players",
  async (importOriginal) => {
    const real =
      await importOriginal<
        typeof import("@/db/games/actions/create-pair-with-players")
      >();
    return {
      ...real,
      createPairWithPlayers: vi.fn(real.createPairWithPlayers),
    };
  },
);
import { createPairWithPlayers } from "@/db/games/actions/create-pair-with-players";
import { closeDb, gameDbFile, requireGameDb } from "@/db/games";
import { findPairs } from "@/db/games/queries/find-pairs";
import { SocketEvents } from "@/socket/socket-events";
import { startRealStack, type RealStack } from "@/socket/test/real-stack";
import { emitWithAck, waitForEvent } from "@/socket/test/socket-helpers";

describe("registerCreateParticipantHandler (integration)", () => {
  let stack: RealStack;
  let director: Awaited<ReturnType<RealStack["connect"]>>;
  beforeEach(async () => {
    // A created game (section A, 4 tables) that has not started.
    stack = await startRealStack({ started: false });
    director = await stack.connect();
  });
  afterEach(async () => {
    await stack.stop();
  });

  function seatPair(initialSeat: string) {
    return emitWithAck(director, SocketEvents.CREATE_PARTICIPANT, {
      gameId: stack.gameId,
      directorToken: stack.directorToken,
      newParticipant: {
        type: "PAIR",
        initialSeat,
        player1: { firstName: "Alice", lastName: "Smith" },
        player2: { firstName: "Bob", lastName: "Jones" },
      },
    });
  }
  const seated = () => findPairs(requireGameDb(stack.gameId));

  it("creates a PAIR participant and notifies the game's room of the seating change", async () => {
    await emitWithAck(director, SocketEvents.JOIN_GAME, {
      gameId: stack.gameId,
    });
    const changed = waitForEvent(director, SocketEvents.GAME_CHANGED);

    const response = await seatPair("A1NS");

    expect(response).toMatchObject({
      success: true,
      data: { key: expect.any(String) },
    });
    // A notification only: what changed, not the new list.
    await expect(changed).resolves.toEqual({
      gameId: stack.gameId,
      topics: ["participants", "results"],
    });
    expect(await seated()).toEqual([
      expect.objectContaining({
        initialSeat: "A1NS",
        player1: expect.objectContaining({ firstName: "Alice" }),
        player2: expect.objectContaining({ firstName: "Bob" }),
      }),
    ]);
  });

  it("rejects a seat outside the section's current table range", async () => {
    // Section A has 4 tables, so A5NS is a ghost seat.
    const response = await seatPair("A5NS");

    expect(response).toMatchObject({ success: false });
    expect(response.error).toMatch(/reorganised|no longer available/i);
    // The ghost pair is never written.
    expect(await seated()).toEqual([]);
  });

  it("returns success: false when creating the pair throws", async () => {
    vi.mocked(createPairWithPlayers).mockRejectedValueOnce(
      new Error("db error"),
    );
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await seatPair("A1NS");

    expect(response).toMatchObject({ success: false });
    expect(await seated()).toEqual([]);
    errSpy.mockRestore();
  });

  it("returns success: false with the db-missing error when getDb resolves null", async () => {
    // The game's database file is gone (the director's session is not).
    closeDb(stack.gameId);
    fs.rmSync(gameDbFile(stack.gameId)!);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await seatPair("A1NS");

    // Infra failures are not leaked to the client; the wrapper acks a generic
    // error and logs the detail server-side.
    expect(response).toMatchObject({
      success: false,
      error: "Internal error",
    });
    errSpy.mockRestore();
  });

  it("maps an unexpected rejection to a generic internal error", async () => {
    vi.mocked(createPairWithPlayers).mockRejectedValueOnce("boom");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await seatPair("A1NS");

    expect(response).toMatchObject({
      success: false,
      error: "Internal error",
    });
    errSpy.mockRestore();
  });
});
