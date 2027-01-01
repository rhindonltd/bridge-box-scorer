import { z } from "zod";
import { notifyGameChanged } from "@/socket/broadcast/game-changed";

import { withDirectorEditRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { respondToActionError } from "@/lib/api/client-error";
import { setSectionMovement } from "@/db/games/actions/set-section-movement";
import { getSectionMovement } from "@/db/games/queries/get-section-movement";
import { resetTimerIfMovementChanged } from "@/socket/broadcast/reset-timer-if-movement-changed";
import {
  selectedMovementSchema,
  swissRoundCountChange,
  withStationaryHistory,
} from "@/model/selected-movement";
import { highestRoundInSection } from "@/db/games/queries/boards";
import { applyTimerRoundCount } from "@/services/timer/apply-round-count";
import { getIO } from "@/socket/websocket";
import { makeTimerBroadcaster } from "@/socket/handlers/timer/broadcast-timer";
import { getSwissBoardHistory } from "@/db/games/queries/swiss-board-history";
import { movementProblem } from "@/modules/movement-catalog/server";
import { failure } from "@/lib/api/failure";

const bodySchema = z.object({
  /** The section's new movement, or null to clear it. */
  movement: selectedMovementSchema.nullable(),
});

/**
 * PUT /api/games/[gameId]/sections/[section]/movement — set the section's
 * movement to `{ movement }` (any `SelectedMovement`), or clear it with
 * `{ movement: null }`. On an actual change, the section's timer is cleared
 * (its round structure is derived from the movement), except when a Swiss
 * event changes only its number of rounds: the timer is then kept and told
 * the new count, and a count below the rounds already drawn is refused (409).
 */
export const PUT = withDirectorEditRoute(
  async ({ gameId, db, section, body }) => {
    if (!section) {
      return failure("Invalid request");
    }

    let selected = body.movement;

    // Refuse a movement that cannot be played (an unknown stored movement, or a
    // spec its generator rejects) now, rather than at the start.
    const problem = selected && (await movementProblem(selected));
    if (problem) {
      return failure(problem);
    }

    try {
      // Read the previous selection first so the broadcaster only clears the
      // timer when the movement actually changed.
      const previous = await getSectionMovement(db, section);
      // A change to a Swiss section's stationary pairs applies to rounds drawn
      // from now on; record the list the rounds already drawn were played under
      // so they keep it (see withStationaryHistory). Any history a client sends
      // is ignored.
      if (selected?.source === "SWISS") {
        const highestRound =
          previous?.source === "SWISS"
            ? (await getSwissBoardHistory(db, section, previous.swiss.tables))
                .highestRound
            : 0;
        selected = withStationaryHistory(previous, selected, highestRound);
      }
      // A Swiss event lengthened or shortened, and nothing else: the rounds
      // already drawn keep their meaning, so the timer is kept and told the
      // new count. It can never be fewer than the rounds already drawn.
      const newRoundCount = swissRoundCountChange(previous, selected);
      if (newRoundCount !== null) {
        const drawn = await highestRoundInSection(db, section);
        if (newRoundCount < drawn) {
          return failure(
            `${drawn} rounds have already been drawn, so the event cannot have fewer.`,
            409,
          );
        }
        await setSectionMovement(gameId, section, selected);
        const io = getIO();
        await applyTimerRoundCount(
          gameId,
          section,
          newRoundCount,
          io ? makeTimerBroadcaster(io) : null,
        );
        notifyGameChanged(gameId, ["game", "results"]);
        return success({});
      }
      await setSectionMovement(gameId, section, selected);
      await resetTimerIfMovementChanged(gameId, section, previous, selected);
      notifyGameChanged(gameId, ["game", "results"]);
      return success({});
    } catch (err) {
      return respondToActionError(
        err,
        `Failed to set movement for section ${section} in game ${gameId}:`,
      );
    }
  },
  { bodySchema },
);
