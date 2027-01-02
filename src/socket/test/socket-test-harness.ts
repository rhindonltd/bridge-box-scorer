import { createServer } from "http";
import { privateParser } from "@/socket/private-parser";
import { Server } from "socket.io";
import { io as Client } from "socket.io-client";

export async function createSocketTestServer(register: (io: Server) => void) {
  const httpServer = createServer();

  // The production parser, so every socket test sends what devices receive
  // (players' EBU numbers removed).
  const io = new Server(httpServer, {
    cors: { origin: "*" },
    parser: privateParser,
  });

  register(io);

  await new Promise<void>((resolve) => {
    httpServer.listen(() => resolve());
  });

  const port = (httpServer.address() as any).port;

  const client = Client(`http://localhost:${port}`);

  await new Promise<void>((resolve, reject) => {
    client.on("connect", resolve);
    client.on("connect_error", reject);
  });

  return {
    io,
    client,
    httpServer,
    port,

    /** Disconnect the client and wait for the server to finish closing. */
    async close() {
      client.disconnect();
      // Closing the Socket.IO server also closes the HTTP server under it.
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}
