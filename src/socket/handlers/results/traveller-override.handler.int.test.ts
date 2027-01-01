/**
 * A director's traveller override on the real stack: the production socket
 * server, the real director check, finalised guard and game database.
 */
import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { closeDb, gameDbFile, requireGameDb } from "@/db/games";
import { SocketEvents } from "@/socket/socket-events";
import { startRealStack, type RealStack } from "@/socket/test/real-stack";
import { emitWithAck, recordEvents, sleep } from "@/socket/test/socket-helpers";

describe("registerTravellerOverrideHandler (integration)", () => {
  let stack: RealStack;
  afterEach(async () => {
    await stack.stop();
  });

  /** A started game, a director device and one in the game's room. */
  async function setup() {
    stack = await startRealStack();
    const director = await stack.connect();
    const watcher = await stack.connect();
    await emitWithAck(watcher, SocketEvents.JOIN_GAME, {
      gameId: stack.gameId,
    });
    const heard = recordEvents(watcher, [SocketEvents.GAME_CHANGED]);
    const board = stack.groups[0][0];
    return { director, heard, board };
  }

  it("writes the override and fans out recomputed snapshots", async () => {
    const { director, heard, board } = await setup();

    const response = await stack.override(director, board, "3NTN=");

    expect(response).toEqual({ success: true, data: null });
    expect(await stack.boardState(board)).toMatchObject({
      status: "OVERRIDDEN",
      directorOverrideResult: "3NTN=",
    });
    await vi.waitFor(() =>
      expect(heard.seen).toEqual([
        {
          event: SocketEvents.GAME_CHANGED,
          payload: {
            gameId: stack.gameId,
            topics: ["results"],
            sections: ["A"],
          },
        },
      ]),
    );
  });

  it("rejects an invalid payload", async () => {
    const { director, board } = await setup();
    const before = await stack.boardState(board);

    const response = await emitWithAck(
      director,
      SocketEvents.OVERRIDE_RESULT_TRAVELLER,
      {},
    );

    expect(response).toMatchObject({
      success: false,
      error: "Invalid request",
    });
    expect(await stack.boardState(board)).toEqual(before);
  });

  it("rejects a non-director", async () => {
    const { director, board } = await setup();
    const before = await stack.boardState(board);

    const response = await emitWithAck(
      director,
      SocketEvents.OVERRIDE_RESULT_TRAVELLER,
      {
        gameId: stack.gameId,
        directorToken: "bad",
        section: board.section,
        roundNumber: board.roundNumber,
        tableNumber: board.tableNumber,
        boardNumber: board.boardNumber,
        result: "3NTN=",
      },
    );

    expect(response).toMatchObject({ success: false, error: "Unauthorized" });
    expect(await stack.boardState(board)).toEqual(before);
  });

  it("returns an error when the game db is missing", async () => {
    const { director, heard, board } = await setup();
    // The game's database file is gone (the director's session is not).
    closeDb(stack.gameId);
    fs.rmSync(gameDbFile(stack.gameId)!);

    const response = await stack.override(director, board, "3NTN=");

    expect(response).toMatchObject({ success: false, error: "Game not found" });
    await sleep(100);
    expect(heard.seen).toEqual([]);
  });

  it("returns an error when the DB write throws (catch block)", async () => {
    const { director, heard, board } = await setup();
    // A real write failure: the boards table refuses every update.
    requireGameDb(stack.gameId).run(
      sql`CREATE TRIGGER refuse_update BEFORE UPDATE ON boards BEGIN SELECT RAISE(ABORT, 'db down'); END`,
    );
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await stack.override(director, board, "3NTN=");

    expect(response).toMatchObject({
      success: false,
      error: "Failed to override result",
    });
    expect(await stack.boardState(board)).toMatchObject({
      directorOverrideResult: null,
    });
    await sleep(100);
    expect(heard.seen).toEqual([]);
    errSpy.mockRestore();
  });
});
