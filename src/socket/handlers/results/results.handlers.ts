import { Server, Socket } from "socket.io";
import { registerTravellerOverrideHandler } from "./traveller-override.handler";
import { registerCancelBoardHandler } from "./cancel-board.handler";
import { registerSetSeatsSwappedHandler } from "./set-seats-swapped.handler";
import { registerRemoveTeamsBoardHandler } from "./remove-teams-board.handler";
import { registerVoidTeamsMatchHandler } from "./void-teams-match.handler";
import { registerVoidPairsMatchHandler } from "./void-pairs-match.handler";
import { registerMarkMismatchHandler } from "./mark-mismatch.handler";
import { registerDealSubmitHandler } from "./deal-submit.handler";
import { registerDealOverrideHandler } from "./deal-override.handler";
import { registerDealImportBulkHandler } from "./deal-import-bulk.handler";

/**
 * The director's results rulings and the deal entries. Each writes, then
 * sends `game:changed` with topic `results` (`notifyGameChanged`), so the
 * results screens ask again over HTTP.
 */
export function registerResultsHandlers(socket: Socket, io: Server) {
  registerTravellerOverrideHandler(socket, io);
  registerCancelBoardHandler(socket, io);
  registerSetSeatsSwappedHandler(socket, io);
  registerRemoveTeamsBoardHandler(socket, io);
  registerVoidTeamsMatchHandler(socket, io);
  registerVoidPairsMatchHandler(socket, io);
  registerMarkMismatchHandler(socket, io);
  registerDealSubmitHandler(socket, io);
  registerDealOverrideHandler(socket, io);
  registerDealImportBulkHandler(socket, io);
}
