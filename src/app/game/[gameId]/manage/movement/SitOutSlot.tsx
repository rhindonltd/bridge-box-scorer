"use client";

export interface SitOutSlotProps {
  /** The sitting-out pair's two name lines. */
  names: [string, string];
  /** The pair's running VP total, or null when not yet on the leaderboard. */
  total: number | null;
  /**
   * Give the bye to the pair the director has picked. Absent while no pair is
   * picked, which disables the slot.
   */
  onGiveBye?: () => void;
}

/**
 * The sit-out (bye) slot of a Swiss Pairs draw review: who sits out this round
 * and their running total. Once the director picks a seated pair, tapping the
 * slot gives that pair the bye instead.
 */
export function SitOutSlot({ names, total, onGiveBye }: SitOutSlotProps) {
  const ready = onGiveBye != null;
  return (
    <button
      type="button"
      onClick={onGiveBye}
      disabled={!ready}
      data-testid="draw-bye"
      className={`rounded-xl border border-dashed p-3 text-left transition ${
        ready
          ? "border-blue-400 bg-blue-50 hover:bg-blue-100"
          : "border-gray-200 bg-gray-50"
      }`}
    >
      <div className="-mx-3 -mt-3 mb-2 flex items-baseline justify-between gap-2 rounded-t-xl bg-gray-200 px-3 py-1.5">
        <span className="text-xs font-semibold text-gray-600">
          Sitting out (bye)
        </span>
        {total != null && (
          <span className="text-xs font-medium text-gray-600 tabular-nums">
            {total.toFixed(2)} VP
          </span>
        )}
      </div>
      {names.map((n, i) => (
        <div key={i} className="text-sm text-gray-800">
          {n}
        </div>
      ))}
      {ready && (
        <div className="mt-1 text-xs text-blue-700">
          Tap to give the bye to the selected pair
        </div>
      )}
    </button>
  );
}
