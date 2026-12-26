"use client";

import { useState } from "react";
import { Toggle } from "@/components/common/Toggle";
import { errorMessage } from "@/lib/client/error-message";
import type { OccupantEligibilityInput } from "@/lib/client/participants";
import type { SubstitutionSeat } from "@/db/games/queries/find-substitution-seats";
import { boardCountLabel } from "./roster-layout";
import type { PairsRosterActions } from "./RosterContext";

/** A substitution seat's full settings, persisted as one unit on any change. */
interface SubSettings {
  /** One merged line (false) or two separate lines (true). */
  split: boolean;
  /** The main-pair occupancy id (merged-line identity; used only when !split). */
  mainId: number;
  /** Per-occupant eligibility for the local ranking, keyed by occupancy id. */
  eligibility: Record<number, boolean>;
}

/**
 * A §2.4.7 substituted seat's settings: whether it scores as one merged line or
 * two separate lines, which pair is the main pair of a merged line, and whether
 * each pair counts for the local ranking. Every change saves at once and is
 * rolled back if the save fails.
 */
export function SubstitutionCard({
  row,
  isPairs,
  onSave,
}: {
  row: SubstitutionSeat;
  /** Shows the pairs-only NGS/Masterpoint warning for a merged line. */
  isPairs: boolean;
  onSave: PairsRosterActions["onSaveSubstitution"];
}) {
  // The anchor + default main pair (the stored main pair, else the arrival
  // anchor). Used to seed the merged-line identity.
  const anchor =
    row.occupants.find((o) => o.isArrivalAnchor) ?? row.occupants[0];
  const defaultMainId = (row.occupants.find((o) => o.isMainPair) ?? anchor).id;

  // The whole seat's current settings in one object, so a single commit can
  // persist any change. Pre-filled from the stored seat state.
  const [settings, setSettings] = useState<SubSettings>(() => ({
    split: row.split,
    mainId: defaultMainId,
    eligibility: Object.fromEntries(
      row.occupants.map((o) => [o.id, o.eligible]),
    ),
  }));
  const [error, setError] = useState<string | null>(null);

  const seatSlug = row.seat.replace(/\W+/g, "-");
  const { split, mainId, eligibility } = settings;
  /* v8 ignore next -- unreachable: mainId is always seeded from, or picked from, row.occupants */
  const mainOccupant = row.occupants.find((o) => o.id === mainId) ?? anchor;
  // The folded-in "(Sub)" pair on a merged line — the occupant that is NOT the
  // main pair. It reacts live to the Main pair pick.
  const subOccupant = row.occupants.find((o) => o.id !== mainOccupant.id);

  // Auto-save: apply the change locally for an instant response, persist the
  // whole settings object, and roll back (restoring the previous state) if the
  // save fails.
  async function commit(next: SubSettings) {
    const previous = settings;
    setSettings(next);
    setError(null);
    try {
      /* v8 ignore next -- unreachable: next.mainId is always one of row.occupants' ids */
      const main = row.occupants.find((o) => o.id === next.mainId) ?? anchor;
      // Each pair carries its own eligibility (its own toggle), whether the
      // seat is split or merged — so a stand-in can be marked without-standing
      // independently of the main pair (the common §2.4.9 case).
      const resolved: OccupantEligibilityInput[] = row.occupants.map((o) => ({
        id: o.id,
        eligible: next.eligibility[o.id],
      }));
      await onSave(row.seat, {
        split: next.split,
        eligibility: resolved,
        // The main-pair choice only applies to a merged (one-line) seat.
        ...(next.split ? {} : { mainOccupancyId: main.id }),
      });
    } catch (err) {
      setSettings(previous);
      setError(errorMessage(err, "Could not save. Please try again."));
    }
  }

  const setSplit = (v: boolean) => void commit({ ...settings, split: v });
  const selectMain = (id: number) => void commit({ ...settings, mainId: id });
  const setOccupantEligible = (id: number, eligible: boolean) =>
    void commit({
      ...settings,
      eligibility: { ...settings.eligibility, [id]: eligible },
    });

  return (
    <div className="flex flex-col gap-3">
      {/* Split is a per-SEAT choice, so it sits above the two pairs: one merged
          line (the pairs share a line, with a Main pair) vs two separate lines
          (each pair ranked on its own boards). */}
      <div className="flex items-center justify-between gap-3">
        <span
          id={`split-label-${seatSlug}`}
          className="text-sm font-medium text-gray-700"
        >
          Split by board?
        </span>
        <Toggle
          value={split}
          onChange={setSplit}
          offLabel="One line"
          onLabel="Two lines"
          labelledBy={`split-label-${seatSlug}`}
        />
      </div>

      {/*
       * Sits directly under the Split toggle, since it explains a consequence
       * of the merged-line (split=off) choice: the folded-in "(Sub)" pair gets
       * no NGS / Masterpoint credit — it all lands on the main pair. Only a
       * PAIRS event assigns per-pair NGS/Masterpoint, so this warning is
       * pairs-only; it names the live main / sub pick so it updates as the
       * director re-picks.
       */}
      {!split && isPairs && subOccupant && (
        <p
          role="note"
          className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"
        >
          One shared line: <strong>{subOccupant.pair}</strong> gets no
          NGS/Masterpoint credit — it all goes to{" "}
          <strong>{mainOccupant.pair}</strong>.
        </p>
      )}

      {/* Both pairs that sat this seat — the original and the later pair — each
          with its Main-pair pick (merged line only) and its eligibility. */}
      <div className="flex flex-col gap-2">
        {row.occupants.map((o) => {
          const isMain = !split && o.id === mainOccupant.id;
          return (
            <div
              key={o.id}
              className="flex flex-col gap-2 rounded-lg border border-gray-200 p-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-semibold text-gray-800">
                  {o.pair}
                  <span className="ml-1 font-normal text-gray-500">
                    — {boardCountLabel(o.boardCount)}
                  </span>
                </div>
                {isMain && (
                  <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                    Main
                  </span>
                )}
              </div>

              {/* Main pair: a merged line has exactly one, so this is a
                  mutually-exclusive radio (picking one unselects the other).
                  Hidden when split (each pair is its own line, no "main"). */}
              {!split && (
                <label className="flex items-center justify-between gap-3">
                  <span className="text-sm text-gray-700">Main pair</span>
                  <input
                    type="radio"
                    name={`main-pair-${seatSlug}`}
                    className="h-4 w-4 cursor-pointer accent-indigo-600"
                    checked={o.id === mainOccupant.id}
                    onChange={() => selectMain(o.id)}
                    aria-label={`Make ${o.pair} the main pair`}
                  />
                </label>
              )}

              <div className="flex items-center justify-between gap-3">
                <span
                  id={`elig-label-${seatSlug}-${o.id}`}
                  className="text-sm text-gray-700"
                >
                  Eligible for local ranking?
                </span>
                <Toggle
                  value={eligibility[o.id]}
                  onChange={(v) => setOccupantEligible(o.id, v)}
                  offLabel="No"
                  onLabel="Yes"
                  labelledBy={`elig-label-${seatSlug}-${o.id}`}
                />
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
