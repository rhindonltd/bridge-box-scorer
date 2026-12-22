"use client";

import { ChevronDown } from "lucide-react";
import type { RosterEntry } from "@/db/games/queries/find-game-roster";
import { STATUS_BADGE } from "@/app/game/[gameId]/manage/roster/status-badge";
import { RosterRowActions } from "./RosterRowActions";
import { seatLabel, statusDetail } from "./roster-layout";
import { useRoster } from "./RosterContext";

/**
 * A container for a single seat, headed by its within-section label ("1NS")
 * and status badge, holding the pair(s) that sat there. Almost always one
 * pair; a §2.4.7 substitution seat holds two (both named in the row). Tapping
 * the row opens that pair's actions.
 */
export function SeatContainer({
  entry,
  open,
  onToggle,
}: {
  entry: RosterEntry;
  open: boolean;
  onToggle: () => void;
}) {
  const { isSwiss } = useRoster();
  const badge = STATUS_BADGE[entry.status];
  const detail = statusDetail(entry, isSwiss);
  // A substituted seat had two pairs, so the header names BOTH (the card below
  // then only needs the Split + per-pair controls, not a repeated name line).
  const names = entry.substitution
    ? entry.substitution.occupants.map((o) => o.pair)
    : null;

  return (
    <li className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      {/* Seat label + status badge sit together on the top strip, so the seat
          number and its state read at a glance before the row is opened. */}
      <div className="flex items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-3 py-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          {seatLabel(entry)}
        </h3>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge.className}`}
        >
          {badge.label}
        </span>
      </div>
      <div>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex w-full items-start justify-between gap-2 p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <div>
            {names ? (
              <div className="text-sm font-semibold text-gray-800">
                {names.map((name, i) => (
                  <div key={i}>{name}</div>
                ))}
              </div>
            ) : (
              <div className="text-sm font-semibold text-gray-800">
                {entry.pair ?? "Seat not filled"}
              </div>
            )}
            {detail && <div className="text-xs text-gray-500">{detail}</div>}
          </div>
          {/* A subtle chevron signals the row expands to reveal its actions;
              it rotates to point up once open. */}
          <ChevronDown
            size={16}
            aria-hidden="true"
            className={`mt-0.5 shrink-0 text-gray-400 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        {open && (
          <div className="border-t border-gray-200 p-3">
            <RosterRowActions entry={entry} />
          </div>
        )}
      </div>
    </li>
  );
}
