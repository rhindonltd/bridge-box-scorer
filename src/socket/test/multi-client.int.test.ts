/**
 * Several devices on the production socket server at once, against real
 * databases: who is told what, by room.
 */
import { afterEach, describe, expect, it } from "vitest";
import { SocketEvents } from "@/socket/socket-events";
import { startRealStack, type RealStack } from "./real-stack";
import { startTimerStack, type TimerStack } from "./timer-stack";
import { emitWithAck, waitForEvent } from "./socket-helpers";

describe("Multi-client Socket.IO scenarios", () => {
  let stop: () => Promise<void>;
  afterEach(async () => {
    await stop();
  });

  /** A created game whose director seats pairs (a broadcast to its room). */
  async function createdGame() {
    const stack: RealStack = await startRealStack({ started: false });
    stop = stack.stop;
    const director = await stack.connect();
    await emitWithAck(director, SocketEvents.JOIN_GAME, {
      gameId: stack.gameId,
    });
    const seatPair = (initialSeat: string) =>
      emitWithAck(director, SocketEvents.CREATE_PARTICIPANT, {
        gameId: stack.gameId,
        directorToken: stack.directorToken,
        newParticipant: {
          type: "PAIR",
          initialSeat,
          player1: { firstName: "A", lastName: "B" },
          player2: { firstName: "C", lastName: "D" },
        },
      });
    return { stack, director, seatPair };
  }

  describe("Room-scoped participant broadcasts", () => {
    it("only clients in the game room are told the seating changed", async () => {
      const { stack, seatPair } = await createdGame();
      const playerInRoom = await stack.connect();
      const playerOutsideRoom = await stack.connect();
      // Only one player joins the game room.
      await emitWithAck(playerInRoom, SocketEvents.JOIN_GAME, {
        gameId: stack.gameId,
      });
      const inRoomReceived = waitForEvent(
        playerInRoom,
        SocketEvents.GAME_CHANGED,
        2000,
      ).catch(() => "timeout");
      const outsideReceived = waitForEvent(
        playerOutsideRoom,
        SocketEvents.GAME_CHANGED,
        500,
      ).catch(() => "timeout");

      expect(await seatPair("A1NS")).toMatchObject({ success: true });

      expect(await inRoomReceived).toEqual({
        gameId: stack.gameId,
        topics: ["participants", "results"],
      });
      expect(await outsideReceived).toBe("timeout");
    });
  });

  describe("Timer broadcasts to room", () => {
    it("players in room receive timer:sync when director starts timer", async () => {
      const t: TimerStack = await startTimerStack();
      stop = t.stop;
      await t.command(SocketEvents.PAUSE_TIMER);
      // The player watches section A's timer (joins that timer room).
      const player = await t.watcher();
      const sync = t.nextSync(player);

      await t.command(SocketEvents.START_TIMER);

      expect(await sync).toMatchObject({
        phase: "play",
        round: 1,
        isRunning: true,
        section: "A",
        serverNow: expect.any(Number),
      });
    });
  });

  describe("Join and leave room mechanics", () => {
    it("client receives room events after joining, stops after leaving", async () => {
      const { stack, director, seatPair } = await createdGame();
      const player = await stack.connect();
      await emitWithAck(player, SocketEvents.JOIN_GAME, {
        gameId: stack.gameId,
      });
      const firstBroadcast = waitForEvent(
        player,
        SocketEvents.GAME_CHANGED,
        1000,
      );

      // Seating a pair notifies the room: used here to prove membership.
      expect(await seatPair("A1NS")).toMatchObject({ success: true });
      expect(await firstBroadcast).toMatchObject({ gameId: stack.gameId });

      // Player leaves: it hears nothing more, though the room still does.
      await emitWithAck(player, SocketEvents.LEAVE_GAME, {
        gameId: stack.gameId,
      });
      const secondBroadcast = waitForEvent(
        player,
        SocketEvents.GAME_CHANGED,
        500,
      ).catch(() => "timeout");
      const stillInRoom = waitForEvent(director, SocketEvents.GAME_CHANGED);

      expect(await seatPair("A2NS")).toMatchObject({ success: true });

      await expect(stillInRoom).resolves.toMatchObject({
        gameId: stack.gameId,
      });
      expect(await secondBroadcast).toBe("timeout");
    });
  });
});
