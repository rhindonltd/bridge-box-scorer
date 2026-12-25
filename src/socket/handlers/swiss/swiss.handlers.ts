import { Server, Socket } from "socket.io";

import {
  registerDrawNextRoundHandler,
  registerPreviewNextRoundHandler,
} from "./draw-next-round.handler";
import {
  registerDrawNextTeamsRoundHandler,
  registerPreviewNextTeamsRoundHandler,
} from "./draw-next-teams-round.handler";
import { registerDrawStatusRequestHandler } from "./draw-status-request.handler";

/**
 * Register the Swiss socket handlers. Swiss (Pairs and Teams) is the movement
 * family whose schedule is drawn live: the director draws each round after the
 * previous one is scored, so each has a director-initiated draw event.
 */
export function registerSwissHandlers(socket: Socket, io: Server) {
  registerPreviewNextRoundHandler(socket, io);
  registerDrawNextRoundHandler(socket, io);
  registerPreviewNextTeamsRoundHandler(socket, io);
  registerDrawNextTeamsRoundHandler(socket, io);
  registerDrawStatusRequestHandler(socket, io);
}
