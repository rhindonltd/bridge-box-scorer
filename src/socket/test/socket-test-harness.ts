import { createServer } from "http";
import { privateParser } from "@/socket/private-parser";
import { Server } from "socket.io";
import { io as Client, Socket as ClientSocket } from "socket.io-client";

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
  const extraClients: ClientSocket[] = [];

  await new Promise<void>((resolve, reject) => {
    client.on("connect", resolve);
    client.on("connect_error", reject);
  });

  return {
    io,
    client,
    httpServer,
    port,

    /**
     * Create an additional client connection to the same server.
     * Useful for multi-client tests (e.g., director + player). `close()`
     * disconnects it with the rest.
     */
    async addClient(): Promise<ClientSocket> {
      const newClient = Client(`http://localhost:${port}`);
      await new Promise<void>((resolve, reject) => {
        newClient.on("connect", resolve);
        newClient.on("connect_error", reject);
      });
      extraClients.push(newClient);
      return newClient;
    },

    /** Disconnect every client and wait for the server to finish closing. */
    async close() {
      client.disconnect();
      for (const extra of extraClients) extra.disconnect();
      // Closing the Socket.IO server also closes the HTTP server under it.
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}
