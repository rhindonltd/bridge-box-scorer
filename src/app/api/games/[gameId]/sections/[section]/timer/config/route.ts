import { z } from "zod";

import { withDirectorEditRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { respondToActionError } from "@/lib/api/client-error";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { findTimerState } from "@/db/games/queries/find-timer-state";
import {
  buildConfiguredTimerState,
  breakConfigSchema,
  toBreakConfigs,
} from "@/modules/timer";
import { clearEngine } from "@/services/timer/engine-store";
import { cancelGameSchedule } from "@/services/timer/scheduler";
import { broadcastTimerConfigSaved } from "@/socket/broadcast/timer-config-saved";
import { getSectionMovement } from "@/db/games/queries/get-section-movement";
import { isSwissMovement } from "@/model/event-format";
import { expectedRounds } from "@/model/selected-movement";
import { failure } from "@/lib/api/failure";

const bodySchema = z.object({
  boardsPerRound: z.number().int().positive(),
  totalRounds: z.number().int().positive(),
  playDuration: z.number().int().positive(),
  moveDuration: z.number().int().positive(),
  timingMode: z.enum(["perRound", "perBoard"]).optional(),
  breaks: z.array(breakConfigSchema).optional(),
  warningSeconds: z.number().int().nonnegative().optional(),
});

/**
 * PUT /api/games/[gameId]/sections/[section]/timer/config — save a section's
 * timer configuration during game setup without starting it (director-only).
 *
 * Persists a "configured but not started" timer state (phase null, not running)
 * to the section's timer metadata and broadcasts `timer:sync` so the setup UI
 * reflects the saved config. Unlike creating a live timer, this never starts an
 * engine or schedules phase transitions — the config is promoted to a live
 * timer only when the game starts. Re-saving overwrites the previous config.
 *
 * A section whose timer is already live (started by the game, running or
 * paused) is refused with 409: its configuration is changed from the timer
 * controls. Bad body → 400; infra failures → 500.
 */
export const PUT = withDirectorEditRoute(
  async ({ db, gameId, section, req }) => {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));

    if (!section || !parsed.success) {
      return failure("Invalid timer configuration");
    }

    const {
      boardsPerRound,
      totalRounds,
      playDuration,
      moveDuration,
      timingMode,
      breaks,
      warningSeconds,
    } = parsed.data;

    try {
      // Only a timer that has not started may be configured: a live one (the
      // game has started it, running or paused) is changed from the timer
      // controls, never replaced by a not-started one.
      const saved = await findTimerState(gameId, section);
      if (saved && (saved.phase !== null || saved.isRunning)) {
        return failure(
          "This timer is already in use. Change it from the timer controls.",
          409,
        );
      }
      // A Swiss section waits for the director to draw each round rather than
      // auto-advancing through a move gap, so stamp that onto the saved config.
      const movement = await getSectionMovement(db, section);
      const requiresDrawBetweenRounds = isSwissMovement(movement);
      // A Swiss event's round count is its movement's (the authority the draw
      // gate also uses), whatever the form sent.
      const swissRounds = requiresDrawBetweenRounds
        ? expectedRounds(movement)
        : null;
      const timerState = buildConfiguredTimerState({
        boardsPerRound,
        totalRounds: swissRounds ?? totalRounds,
        playDuration,
        moveDuration,
        timingMode,
        breaks: toBreakConfigs(breaks),
        warningSeconds,
        requiresDrawBetweenRounds,
      });

      await updateTimerState(gameId, section, timerState);
      // Drop any cached in-memory engine, and any pending phase change on it,
      // so the next snapshot read (timer:requestState → getEngine) rebuilds
      // from the freshly-saved state and no old timeout can write over it.
      cancelGameSchedule(gameId, section);
      clearEngine(gameId, section);
      broadcastTimerConfigSaved(gameId, section, timerState);

      return success({});
    } catch (err) {
      return respondToActionError(
        err,
        `Failed to save timer config for game ${gameId} section ${section}:`,
      );
    }
  },
);
