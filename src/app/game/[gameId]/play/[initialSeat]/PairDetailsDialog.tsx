"use client";

import { Modal, ModalTitle } from "@/components/common/Modal";

import type { SeatedPair } from "@/context/AssignmentContext";
import { stripSectionPrefix } from "@/model/pair-label";

/** Full side name shown in the dialog (matches the waiting-screen wording). */
const DIRECTION_LABEL: Record<"NS" | "EW", string> = {
  NS: "North–South",
  EW: "East–West",
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** This seat's pair (its two players + side), or null while still loading. */
  pair: SeatedPair | null;
  /** The pair's number, shown when a movement has been selected. */
  pairId: string | null;
  /**
   * The pair's section letter. Only passed for a multi-section game; when null
   * no "Section:" line is shown.
   */
  section?: string | null;
}

/**
 * Shows the seated pair's own details: their pair number (once a movement is
 * set; until then, the side they sat down at), and the two players' names with each player's
 * national/EBU number when one is on record. Presentational only — the pair
 * comes from {@link useAssignment}; this component just renders it.
 */
export function PairDetailsDialog({
  open,
  onOpenChange,
  pair,
  pairId,
  section = null,
}: Props) {
  return (
    <Modal open={open} onClose={() => onOpenChange(false)}>
      <ModalTitle
        className={`${pairId == null ? "mb-1" : "mb-4"} text-lg font-semibold text-gray-900`}
      >
        {pairId != null ? (
          <>
            {section && <span className="block">Section: {section}</span>}
            <span className="block">Pair: {stripSectionPrefix(pairId)}</span>
          </>
        ) : (
          "Pair details"
        )}
      </ModalTitle>

      {pair ? (
        <>
          {/* The side is only shown before a movement gives the pair a
                      number. Once it has one, a direction-qualified number
                      ("1NS") already says it, and in a movement where pairs
                      change direction (a Howell, "3") the starting seat's side
                      would be misleading. */}
          {pairId == null && (
            <p className="mb-4 text-sm text-gray-600">
              {DIRECTION_LABEL[pair.side]}
            </p>
          )}

          <ul className="flex flex-col gap-3">
            {pair.players.map((player) => (
              <li
                key={player.id}
                className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3"
              >
                <div className="text-base font-semibold text-gray-900">
                  {player.firstName} {player.lastName}
                </div>
                {player.nationalId && (
                  <div className="text-sm text-gray-600">
                    No. {player.nationalId}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="py-6 text-center text-sm text-gray-500">
          Loading pair details…
        </p>
      )}

      <button
        type="button"
        onClick={() => onOpenChange(false)}
        className="mt-6 w-full rounded-xl bg-gray-100 py-3 text-base font-semibold text-gray-900 transition hover:bg-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        Done
      </button>
    </Modal>
  );
}
