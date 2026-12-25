"use client";

import { useState } from "react";
import { PillToggle } from "@/components/common/PillToggle";
import { errorMessage } from "@/lib/client/error-message";
import type { AbsentPair } from "@/db/games/queries/find-absent-pairs";
import type { AbsenceTreatment } from "@/model/absence";

/**
 * The AVE−/AVE+ vs Removed choice for a late / withdrawn pair's missed boards.
 * Saves as soon as it is changed, and reverts if the save fails.
 */
export function AbsenceChoice({
  row,
  label,
  onSetTreatment,
}: {
  row: AbsentPair;
  /** What to call an unnamed pair (its movement id), when `row.pair` is null. */
  label: string;
  onSetTreatment: (seat: string, treatment: AbsenceTreatment) => Promise<void>;
}) {
  const [treatment, setTreatment] = useState<AbsenceTreatment>(row.treatment);
  const [error, setError] = useState<string | null>(null);
  const seatSlug = row.seat.replace(/\W+/g, "-");

  async function change(next: AbsenceTreatment) {
    const previous = treatment;
    setTreatment(next);
    setError(null);
    try {
      await onSetTreatment(row.seat, next);
    } catch (err) {
      setTreatment(previous);
      setError(errorMessage(err, "Could not save. Please try again."));
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium text-gray-700">Missed boards</span>
      <PillToggle<AbsenceTreatment>
        name={`absence-${seatSlug}`}
        legend={`Missed boards for ${row.pair ?? label}`}
        options={[
          { value: "AVERAGE", label: "AVE− / AVE+" },
          { value: "REMOVED", label: "Remove" },
        ]}
        value={treatment}
        onChange={(v) => void change(v)}
      />
      <span className="text-xs text-gray-500">
        {treatment === "AVERAGE"
          ? row.pair
            ? "This pair gets AVE− and its opponents AVE+ on each missed board."
            : "Its opponents get AVE+ on each board they can't play."
          : "The boards are taken out of the movement; its opponents are scored as if they sat out."}
      </span>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
