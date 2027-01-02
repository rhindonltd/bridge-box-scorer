"use client";

import type { ClientSection } from "@/hooks/use-sections";
import { errorMessage } from "@/lib/client/error-message";
import { evictParticipant } from "@/lib/client/participants";
import { saveSectionMovement } from "@/lib/client/sections";
import type { Seat } from "@/model/participants";
import { toggleStationaryPair } from "@/model/selected-movement";
import { swissPairIdFromHomeSeat } from "@/modules/swiss";

/**
 * The director's per-seat actions in the table dialog: evict a pair, and for a
 * Swiss section mark a pair stationary (it keeps its table and direction for
 * the whole event).
 */
export function useTableSeatActions(
  gameId: string,
  section: ClientSection | undefined,
  /** Called once a pair has been evicted, to close the dialog. */
  onEvicted: () => void,
) {
  // Only a Swiss section can mark pairs stationary, so this is null otherwise.
  const swissSpec =
    section?.selectedMovement?.source === "SWISS"
      ? section.selectedMovement.swiss
      : null;

  async function evict(seat: Seat) {
    if (!confirm("Evict this pair from the table?")) return;
    try {
      await evictParticipant(gameId, seat);
      onEvicted();
    } catch (err) {
      alert(errorMessage(err, "Failed to evict participant"));
    }
  }

  // Flips the pair's id in the Swiss spec's stationaryPairs and saves the
  // whole spec.
  async function toggleStationary(tableNumber: number, ns: boolean) {
    /* v8 ignore next -- defensive guard: the stationary toggle only renders in
       the modal when swissSpec != null, which implies a section, so this
       early-return is unreachable through the UI. */
    if (!section || !swissSpec) return;

    const pairId = swissPairIdFromHomeSeat(swissSpec.tables, {
      tableNumber,
      direction: ns ? "NS" : "EW",
    });

    try {
      await saveSectionMovement(gameId, section.section, {
        source: "SWISS",
        swiss: {
          ...swissSpec,
          stationaryPairs: toggleStationaryPair(
            swissSpec.stationaryPairs,
            pairId,
          ),
        },
      });
    } catch (err) {
      alert(errorMessage(err, "Failed to update stationary"));
    }
  }

  return { isSwiss: swissSpec != null, evict, toggleStationary };
}
