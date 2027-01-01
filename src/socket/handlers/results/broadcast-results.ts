import "server-only";

import { Server } from "socket.io";
import { pushSwissDrawStatus } from "@/socket/broadcast/swiss-draw-status";
import { notifyGameChanged } from "@/socket/broadcast/game-changed";
import {
  getBoardInstances,
  buildTeamTravellerMatches,
} from "@/services/board-service";
import { getAnySectionMovement } from "@/db/games/queries/get-section-movement";
import type { Db } from "@/db/games";
import { isTeamsMovement } from "@/model/event-format";

/**
 * The traveller for a single board: every table's line for it (names, result,
 * status) and, for a teams game, the team-match framing. What
 * `GET .../boards/[n]/traveller` answers.
 *
 * It carries NO hands. A board's hands are shown only to the director and to a
 * pair that has played the board; they come from `GET .../boards/[n]/deal`
 * (see `hasPairPlayedBoard`).
 *
 * A pure payload builder: it reads the database and returns data, with nothing
 * socket-specific in it. (It moves with the results code in the server
 * restructure.)
 */
export async function buildTravellerPayload(db: Db, boardNumber: number) {
  const [instances, movement] = await Promise.all([
    getBoardInstances(db, boardNumber),
    getAnySectionMovement(db),
  ]);

  // For a teams movement, add the team-match framing so the director traveller
  // can present the flat per-table rows as team-vs-team cards (open/closed
  // rooms, team names, per-board IMP margin). A pairs movement gets an empty
  // array.
  const teamMatches = isTeamsMovement(movement)
    ? await buildTeamTravellerMatches(db, boardNumber)
    : [];

  return { instances, teamMatches };
}

/**
 * A board's results changed (a confirmed result, a director ruling, a deal
 * entered): tell the game's screens to ask again (`game:changed`, topic
 * `results`), and tell director devices whether a Swiss section's next round
 * can now be drawn. Call it after the change is committed.
 */
export async function broadcastResultsChanged(
  io: Server,
  gameId: string,
): Promise<void> {
  notifyGameChanged(gameId, ["results"], io);
  await pushSwissDrawStatus(io, gameId);
}

/**
 * Something the results screens read changed other than a board's result (a
 * pair seated, withdrawn or handed over, a Swiss round drawn): tell the game's
 * screens to ask again. Call it after the change is committed.
 */
export async function broadcastLeaderboardChanged(
  io: Server | null,
  gameId: string,
): Promise<void> {
  notifyGameChanged(gameId, ["results"], io);
}
