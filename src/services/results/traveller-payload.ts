import "server-only";

import {
  getBoardInstances,
  buildTeamTravellerMatches,
} from "@/services/results/traveller-service";
import { getAnySectionMovement } from "@/db/game/queries/get-section-movement";
import type { Db } from "@/db/game";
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
