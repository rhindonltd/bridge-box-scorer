import "server-only";

import { requireGameDb } from "@/db/game";
import { TimerState } from "@/modules/timer";
import { metadata } from "@/db/game/tables/metadata";
import { SectionLetter } from "@/model/participants";
import { timerKey } from "@/db/game/queries/find-timer-state";

/**
 * Persist a single section's timer state, keyed by `timer:{section}` in the
 * game's metadata. Upserts so re-saving overwrites the section's config/state.
 */
export async function updateTimerState(
  gameId: string,
  section: SectionLetter,
  timerState: TimerState,
) {
  const db = requireGameDb(gameId);

  await db
    .insert(metadata)
    .values({
      key: timerKey(section),
      value: JSON.stringify(timerState),
    })
    .onConflictDoUpdate({
      target: metadata.key,
      set: {
        value: JSON.stringify(timerState),
      },
    });
}
