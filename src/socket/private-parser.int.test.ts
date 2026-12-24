// @vitest-environment node
import { describe, it, expect, afterEach } from "vitest";
import type { Socket } from "socket.io";
import { createSocketTestServer } from "@/socket/test/socket-test-harness";

describe("privateParser (the Socket.IO server's encoder)", () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await close?.();
  });

  it("removes EBU numbers from what devices receive, but not from what they send", async () => {
    let received: unknown;
    const server = await createSocketTestServer((io) => {
      io.on("connection", (socket: Socket) => {
        socket.on("join-pair", (pair: unknown, ack: (r: unknown) => void) => {
          received = pair;
          ack({ success: true, data: pair });
          io.emit("participants", { participants: [pair] });
        });
      });
    });
    close = server.close;
    const pair = { player1: { firstName: "Ann", nationalId: "1001" } };
    const broadcast = new Promise((resolve) =>
      server.client.once("participants", resolve),
    );
    const reply = await server.client.emitWithAck("join-pair", pair);

    // The server got the number the device sent (for the duplicate check).
    expect(received).toEqual(pair);
    // Neither the reply nor the broadcast carries it back out.
    expect(reply).toEqual({
      success: true,
      data: { player1: { firstName: "Ann" } },
    });
    expect(await broadcast).toEqual({
      participants: [{ player1: { firstName: "Ann" } }],
    });
  });
});
