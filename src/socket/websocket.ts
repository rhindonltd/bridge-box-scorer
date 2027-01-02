import { Server } from "socket.io";
import http from "http";
import { registerGameHandlers } from "@/socket/handlers/game/game.handlers";
import { registerTimerHandlers } from "./handlers/timer/timer.handlers";
import { registerRulingHandlers } from "./handlers/rulings/rulings.handlers";
import { registerDealHandlers } from "./handlers/deals/deals.handlers";
import { registerSwissHandlers } from "./handlers/swiss/swiss.handlers";
import { registerDirectorHandlers } from "./handlers/director/director.handlers";
import { logger } from "@/lib/log";
import { appUrl } from "@/lib/config";
import { privateParser } from "@/socket/private-parser";
import { getIO, setIO } from "@/socket/io";

export function startSocketServer(server: http.Server) {
  const io = new Server(server, {
    // Strips players' EBU numbers from everything sent to devices.
    parser: privateParser,
    // Devices load the app from this server and connect back to the same
    // origin, which CORS never restricts. This only lets a page served from
    // `appUrl()` on another origin use the HTTP long-polling transport. It is
    // not an access control: director and player actions are checked by token.
    cors: {
      origin: appUrl(),
    },
  });
  setIO(io);

  // Low-level engine failures (bad handshakes, transport errors) surface here
  // before a Socket instance exists. Logged at debug — noisy and usually benign
  // (e.g. a client's transport upgrade failing over) but useful when diagnosing
  // connectivity problems on the appliance's local network.
  io.engine.on("connection_error", (err) => {
    // `errorCode` (not `code`) so this Socket.IO status code isn't caught by the
    // secret-`code` redaction rule.
    logger.debug(
      { errorCode: err.code, message: err.message, context: err.context },
      "Socket.IO engine connection error",
    );
  });

  io.on("connection", (socket) => {
    logger.debug({ socketId: socket.id }, "Socket connected");

    socket.on("disconnect", (reason) => {
      logger.debug({ socketId: socket.id, reason }, "Socket disconnected");
    });

    registerGameHandlers(socket, requireIO());
    registerTimerHandlers(socket, requireIO());
    registerRulingHandlers(socket, requireIO());
    registerDealHandlers(socket, requireIO());
    registerSwissHandlers(socket, requireIO());
    registerDirectorHandlers(socket, requireIO());
  });

  return io;
}

/** Internal variant that asserts the server is initialized (connection setup). */
function requireIO(): Server {
  const io = getIO();
  if (!io) {
    throw new Error("Socket.io not initialized");
  }

  return io;
}

/**
 * Close the Socket.IO server (disconnecting all clients) as part of graceful
 * shutdown. Resolves once the server has fully closed. Safe to call when the
 * server was never started.
 */
export function closeSocketServer(): Promise<void> {
  return new Promise((resolve) => {
    const io = getIO();
    if (!io) {
      resolve();
      return;
    }
    io.close(() => {
      setIO(null);
      resolve();
    });
  });
}
