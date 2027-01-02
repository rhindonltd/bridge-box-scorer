import { Server, Socket } from "socket.io";
import { registerTravellerOverrideHandler } from "./traveller-override.handler";
import { registerCancelBoardHandler } from "./cancel-board.handler";
import { registerSetSeatsSwappedHandler } from "./set-seats-swapped.handler";
import { registerRemoveTeamsBoardHandler } from "./remove-teams-board.handler";
import { registerVoidTeamsMatchHandler } from "./void-teams-match.handler";
import { registerVoidPairsMatchHandler } from "./void-pairs-match.handler";
import { registerMarkMismatchHandler } from "./mark-mismatch.handler";
/**
 * The director's rulings on a board or match (`traveller:*`). Each checks the
 * director, writes, then sends `game:changed` with topic `results`
 * (`notifyGameChanged`), so the results screens ask again over HTTP. The
 * shared steps are in `director-board-ruling.ts`.
 */
export function registerRulingHandlers(socket: Socket, io: Server) {
  registerTravellerOverrideHandler(socket, io);
  registerCancelBoardHandler(socket, io);
  registerSetSeatsSwappedHandler(socket, io);
  registerRemoveTeamsBoardHandler(socket, io);
  registerVoidTeamsMatchHandler(socket, io);
  registerVoidPairsMatchHandler(socket, io);
  registerMarkMismatchHandler(socket, io);
}
