"use client";

import { useState } from "react";
import { StandingForm } from "@/app/game/[gameId]/manage/roster/StandingForm";
import { errorMessage } from "@/lib/client/error-message";
import type { StandingChange } from "@/lib/client/standings";
import type { RosterStatus } from "@/db/game/queries/find-game-roster";

/**
 * The full Active / Withdrawn / Late / No standing editor (round, REMOVE vs
 * PENALISED, fine %), as the old Manage Tables screen did. Used for Swiss Pairs
 * and for Teams: neither has pre-scheduled boards to mark absent, so this only
 * records the standing; the draw and scoring read it from there. `seat` is the
 * seat the standing is stored on (for a team, its home NS seat).
 */
export function StandingControl({
  seat,
  label,
  status,
  onChangeStanding,
}: {
  seat: string;
  /** Names the contestant for the editor's accessible labels. */
  label: string;
  status: RosterStatus;
  /** Rejects with a message on failure, which the editor shows. */
  onChangeStanding: (seat: string, change: StandingChange) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="w-full rounded-lg border border-gray-300 bg-white py-2 text-sm font-semibold text-gray-800 transition hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
      >
        Change standing
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {error && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {error}
        </p>
      )}
      <StandingForm
        label={label}
        current={
          status === "WITHDRAWN" ||
          status === "LATE" ||
          status === "WITHOUT_STANDING"
            ? status
            : "ACTIVE"
        }
        onCancel={() => setEditing(false)}
        onSave={(change) => {
          setError(null);
          onChangeStanding(seat, change).then(
            () => setEditing(false),
            (err: unknown) =>
              setError(errorMessage(err, "Could not save. Please try again.")),
          );
        }}
      />
    </div>
  );
}
