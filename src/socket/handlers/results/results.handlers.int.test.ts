/**
 * The results handlers as the production socket server registers them, on the
 * real stack.
 */
import { afterEach, describe, expect, it } from "vitest";
import { SocketEvents } from "@/socket/socket-events";
import { startRealStack, type RealStack } from "@/socket/test/real-stack";
import { emitWithAck } from "@/socket/test/socket-helpers";

describe("registerResultsHandlers (integration)", () => {
  let stack: RealStack;
  afterEach(async () => {
    await stack.stop();
  });

  it("wires the director ruling handlers", async () => {
    stack = await startRealStack();
    const client = await stack.connect();
    const board = stack.groups[0][0];

    // traveller:overrideResult -> registerTravellerOverrideHandler: refused
    // for a wrong director token, which proves it is registered.
    const override = await emitWithAck(
      client,
      SocketEvents.OVERRIDE_RESULT_TRAVELLER,
      {
        gameId: stack.gameId,
        directorToken: "tok",
        section: board.section,
        roundNumber: board.roundNumber,
        tableNumber: board.tableNumber,
        boardNumber: board.boardNumber,
        result: "3NTN=",
      },
    );
    expect(override).toMatchObject({ success: false, error: "Unauthorized" });
  });
});
