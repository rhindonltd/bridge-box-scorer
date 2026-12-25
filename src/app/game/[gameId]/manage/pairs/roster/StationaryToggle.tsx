"use client";

import { useState } from "react";
import { Toggle } from "@/components/common/Toggle";
import { errorMessage } from "@/lib/client/error-message";
import type { RosterEntry } from "@/db/games/queries/find-game-roster";
import { useRoster } from "./RosterContext";

/**
 * Swiss Pairs: mark a pair stationary (it keeps its table and direction for the
 * whole event) or release it. Saves as soon as it is flipped and reverts if the
 * save fails. Hidden when the container supplies no control, or the pair has no
 * movement id to mark.
 */
export function StationaryToggle({ entry }: { entry: RosterEntry }) {
  const { stationary: control } = useRoster();
  const [pending, setPending] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  const current = control?.isStationary(entry) ?? null;
  if (!control || current == null) return null;

  const value = pending ?? current;
  const labelId = `stationary-${entry.seat.replace(/\W+/g, "-")}`;

  async function change(next: boolean) {
    if (next === value) return;
    setError(null);
    setPending(next);
    try {
      await control!.toggle(entry);
    } catch (err) {
      setError(errorMessage(err, "Could not save. Please try again."));
    } finally {
      // The container's data now carries the saved value (or the unchanged one
      // after a failure), so stop overriding it.
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <span id={labelId} className="text-sm font-medium text-gray-700">
          Stationary
        </span>
        <Toggle
          value={value}
          offLabel="No"
          onLabel="Yes"
          labelledBy={labelId}
          onChange={(next) => void change(next)}
        />
      </div>
      <p className="text-xs text-gray-500">
        Applies to rounds drawn from now on; rounds already drawn stay as they
        were.
      </p>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
