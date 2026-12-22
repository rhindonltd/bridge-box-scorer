"use client";

import { useId } from "react";
import { Toggle } from "@/components/common/Toggle";

/**
 * Whether a multi-section game is ranked as one field across all sections or
 * section by section. A per-game setting, shown above the per-section card.
 */
export function CombinedRankingRow({
  combined,
  onChange,
}: {
  combined: boolean;
  onChange: (combined: boolean) => void;
}) {
  const labelId = useId();
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
      <label id={labelId} className="text-sm font-semibold text-gray-700">
        Combined ranking across sections
      </label>
      <Toggle
        value={combined}
        offLabel="Separate"
        onLabel="Combined"
        labelledBy={labelId}
        onChange={onChange}
      />
    </div>
  );
}
