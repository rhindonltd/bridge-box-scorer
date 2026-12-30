import { useMemo, useState } from "react";
import type { SwissPreviewAck } from "@/lib/client/swiss";
import {
  evaluateSwissSeating,
  reassignBye,
  rehydrateAdvisoryInputs,
  swapPairs,
  type SwissPairId,
  type SwissSeating,
} from "@/modules/swiss";
import { useSwapPicker } from "./SwissDrawReview";

/**
 * The director's edits to a previewed Swiss Pairs draw: the seating and sit-out
 * pair as edited so far, the pair picked for a swap, and the advisories
 * re-checked after each edit (the same pure check the server ran).
 *
 * Stationary pairs keep their home seat all event, so they can be neither
 * swapped nor given the bye. The screen locks their chips; `pickPair` and
 * `giveBye` are only offered for pairs that may move.
 */
export function useSwissDrawEditing(preview: SwissPreviewAck) {
  const [seating, setSeating] = useState<SwissSeating[]>(preview.seating);
  const [sitOutPairId, setSitOutPairId] = useState<SwissPairId | null>(
    preview.sitOutPairId,
  );
  const picker = useSwapPicker<SwissPairId>((first, second) =>
    setSeating((s) => swapPairs(s, first, second)),
  );

  // The event history the advisories are computed against (same as the server).
  const drawInput = useMemo(
    () => rehydrateAdvisoryInputs(preview.advisoryInputs),
    [preview.advisoryInputs],
  );
  const advisories = useMemo(
    () => evaluateSwissSeating(seating, sitOutPairId, drawInput),
    [seating, sitOutPairId, drawInput],
  );
  const stationaryPairIds = useMemo(
    () => new Set(drawInput.stationary.keys()),
    [drawInput],
  );
  // Tables the director should check (a repeat pairing or stationary conflict).
  const problemTables = useMemo(
    () => new Set(advisories.problemTables),
    [advisories],
  );

  // Running VP total per pair, from the standings the draw ranked on.
  const totals = useMemo(
    () => new Map(preview.standings.map((s) => [s.id, s.total])),
    [preview.standings],
  );

  /** Give the bye to `incoming`, seating the pair that was sitting out. */
  function giveBye(sitOut: SwissPairId, incoming: SwissPairId) {
    const result = reassignBye(seating, sitOut, incoming);
    setSeating(result.seating);
    setSitOutPairId(result.sitOutPairId);
    picker.clear();
  }

  return {
    seating,
    sitOutPairId,
    selected: picker.selected,
    pickPair: picker.pick,
    giveBye,
    advisories,
    advisoryMessages: advisoryMessages(advisories),
    isStationary: (id: SwissPairId) => stationaryPairIds.has(id),
    isProblemTable: (tableNumber: number) => problemTables.has(tableNumber),
    totalFor: (id: SwissPairId) => totals.get(id) ?? null,
  };
}

/** The warnings to show for a draw's advisories, in a fixed order. */
function advisoryMessages(
  advisories: ReturnType<typeof evaluateSwissSeating>,
): string[] {
  const messages: string[] = [];
  if (advisories.hadUnavoidableRepeat) {
    messages.push(
      "A pairing repeats an earlier-round opponent. You can adjust the seating or accept it.",
    );
  }
  if (advisories.hadStationaryConflict) {
    messages.push(
      "A stationary pair is not at its home seat, or two stationary pairs meet.",
    );
  }
  if (advisories.byeRepeat) {
    messages.push("The pair sitting out has already had a bye.");
  }
  return messages;
}
