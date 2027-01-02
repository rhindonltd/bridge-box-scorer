import { Server, Socket } from "socket.io";
import { registerDealSubmitHandler } from "./deal-submit.handler";
import { registerDealOverrideHandler } from "./deal-override.handler";
import { registerDealImportBulkHandler } from "./deal-import-bulk.handler";

/**
 * A board's hands (`deal:*`): a seat entering the deal it played, and the
 * director entering, correcting or importing a set. Each writes, then sends
 * `game:changed` with topic `results`. Who may read the hands back is in
 * `services/play/deal-access.ts`.
 */
export function registerDealHandlers(socket: Socket, io: Server) {
  registerDealSubmitHandler(socket, io);
  registerDealOverrideHandler(socket, io);
  registerDealImportBulkHandler(socket, io);
}
