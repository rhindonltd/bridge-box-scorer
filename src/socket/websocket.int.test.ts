/**
 * The Socket.IO bootstrap (`startSocketServer`, `closeSocketServer`, and the
 * shared server it records for `getIO`)
 * on a real HTTP server and a real client, as `server.ts` uses it.
 */
import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { io as Client, type Socket as ClientSocket } from "socket.io-client";
import { closeSocketServer, startSocketServer } from "@/socket/websocket";
import { getIO } from "@/socket/io";
import { SocketEvents } from "@/socket/socket-events";
import { emitWithAck, waitForEvent } from "@/socket/test/socket-helpers";

let client: ClientSocket | undefined;

afterEach(async () => {
  client?.disconnect();
  client = undefined;
  await closeSocketServer();
});

async function listen() {
  const httpServer = createServer();
  const io = startSocketServer(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address() as AddressInfo;
  return { httpServer, io, port };
}

async function connect(port: number) {
  client = Client(`http://localhost:${port}`, { transports: ["websocket"] });
  await waitForEvent(client, "connect");
  return client;
}

describe("startSocketServer", () => {
  it("makes the server reachable through getIO", async () => {
    expect(getIO()).toBeNull();
    const { io } = await listen();
    expect(getIO()).toBe(io);
  });

  it("registers the game handlers on every connection", async () => {
    const { port, io } = await listen();
    const device = await connect(port);

    const ack = await emitWithAck(device, SocketEvents.JOIN_GAME, {
      gameId: "g1",
    });

    expect(ack).toEqual({ success: true, data: undefined });
    expect(io.sockets.adapter.rooms.get("game:g1")?.size).toBe(1);
  });

  it("carries on when a device disconnects or a handshake fails", async () => {
    const { port, io } = await listen();
    const device = await connect(port);
    device.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 50));

    // The engine reports a failed handshake before any socket exists.
    expect(() =>
      io.engine.emit("connection_error", {
        code: 1,
        message: "Transport unknown",
        context: {},
      }),
    ).not.toThrow();
    expect(getIO()).toBe(io);
  });

  it("refuses a connection if the server was removed from the process", async () => {
    const { io } = await listen();
    const slot = globalThis as { __bridgeBoxIO?: unknown };
    const kept = slot.__bridgeBoxIO;
    slot.__bridgeBoxIO = null;
    try {
      expect(() =>
        // A namespace's own `emit` broadcasts to clients; this is the plain
        // event the server's `connection` listener receives.
        EventEmitter.prototype.emit.call(io.sockets, "connection", {
          id: "s1",
          on: () => {},
        }),
      ).toThrow("Socket.io not initialized");
    } finally {
      slot.__bridgeBoxIO = kept;
    }
  });
});

describe("closeSocketServer", () => {
  it("disconnects devices and clears getIO", async () => {
    const { port } = await listen();
    const device = await connect(port);

    await closeSocketServer();

    expect(getIO()).toBeNull();
    await new Promise<void>((resolve) => {
      if (!device.connected) resolve();
      else device.on("disconnect", () => resolve());
    });
    expect(device.connected).toBe(false);
  });

  it("resolves at once when no server was started", async () => {
    expect(getIO()).toBeNull();
    await expect(closeSocketServer()).resolves.toBeUndefined();
  });
});
