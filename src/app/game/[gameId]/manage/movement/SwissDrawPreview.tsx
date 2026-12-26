"use client";

import type { SwissPreviewAck } from "@/lib/client/swiss";
import type { SwissPairId, SwissSeating } from "@/modules/swiss";
import { DrawCard, DrawChip, DrawReviewLayout } from "./SwissDrawReview";
import { HalfMatchCard } from "./HalfMatchCard";
import { SitOutSlot } from "./SitOutSlot";
import { usePairNames } from "./swiss-draw-names";
import { useSwissDrawEditing } from "./use-swiss-draw-editing";

export interface SwissDrawPreviewProps {
  preview: SwissPreviewAck;
  /** True while the commit request is in flight. */
  committing: boolean;
  /** Inline error from a failed commit, if any. */
  error: string | null;
  /** Accept the (possibly edited) seating, plus the (read-only) half-match group. */
  onConfirm: (
    seating: SwissSeating[],
    sitOutPairId: SwissPairId | null,
    halfMatch: SwissPreviewAck["halfMatch"],
  ) => void;
  onCancel: () => void;
}

/**
 * Full-screen review of a freshly-drawn Swiss round before it is committed.
 *
 * Shows each table's proposed pairing with player names and the sit-out (bye)
 * pair, plus advisories (a repeat pairing, a stationary conflict, a bye
 * repeat). The director may hand-adjust before accepting: tap two pairs to
 * swap their seats, or tap a seated pair then the bye slot to make that pair
 * sit out instead. Advisories re-check live on every edit (the same pure check
 * the server ran) but never block — the director can commit an override. OK
 * commits exactly what is shown; Cancel discards it (nothing was written).
 */
export function SwissDrawPreview({
  preview,
  committing,
  error,
  onConfirm,
  onCancel,
}: SwissDrawPreviewProps) {
  const nameLines = usePairNames(preview.named);
  const draw = useSwissDrawEditing(preview);
  const { seating, sitOutPairId, selected, advisoryMessages } = draw;

  return (
    <DrawReviewLayout
      testId="swiss-draw-preview"
      roundNumber={preview.roundNumber}
      intro={
        <>
          Review the draw for round {preview.roundNumber}. Tap two pairs to swap
          their seats
          {sitOutPairId != null
            ? ", or tap a pair then the sit-out slot to give it the bye"
            : ""}
          . Stationary pairs (amber) stay put and can&apos;t be moved. Each pair
          shows its current total (the order the draw ranks on). Nothing is
          saved until you tap OK.
        </>
      }
      advisories={
        advisoryMessages.length > 0 ? (
          <ul className="list-disc pl-5">
            {advisoryMessages.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        ) : null
      }
      error={error}
      committing={committing}
      // A half-match round's three group pairs aren't in `seating`, so the
      // ordinary structural check (which expects a complete field) would flag
      // them as missing. The group isn't editable here, so trust the server's
      // draw and don't block on that advisory for a half-match.
      confirmDisabled={
        preview.halfMatch == null && draw.advisories.structuralError
      }
      onCancel={onCancel}
      onConfirm={() => onConfirm(seating, sitOutPairId, preview.halfMatch)}
    >
      {seating.map((table) => (
        <DrawCard
          key={table.tableNumber}
          testId={`table-card-${table.tableNumber}`}
          title={<>Table {table.tableNumber}</>}
          problem={
            draw.isProblemTable(table.tableNumber) ? "Check this table" : null
          }
        >
          {(
            [
              ["N/S", table.ns],
              ["E/W", table.ew],
            ] as const
          ).map(([label, pairId]) => (
            <PairChip
              key={label}
              label={label}
              names={nameLines(pairId)}
              total={draw.totalFor(pairId)}
              stationary={draw.isStationary(pairId)}
              selected={selected === pairId}
              onClick={() => draw.pickPair(pairId)}
            />
          ))}
        </DrawCard>
      ))}

      {sitOutPairId != null && (
        <SitOutSlot
          names={nameLines(sitOutPairId)}
          total={draw.totalFor(sitOutPairId)}
          onGiveBye={
            selected != null
              ? () => draw.giveBye(sitOutPairId, selected)
              : undefined
          }
        />
      )}

      {preview.halfMatch != null && (
        <HalfMatchCard
          anchorTable={preview.halfMatch.anchorTable}
          group={preview.halfMatch.group}
          nameLines={nameLines}
        />
      )}
    </DrawReviewLayout>
  );
}

/**
 * A pair in the draw: its direction and running VP total in the band, its two
 * players below. A stationary pair (fixed seat all event) is amber, marked,
 * and can't be swapped, matching the table-setup screen.
 */
function PairChip({
  label,
  names,
  total,
  stationary,
  selected,
  onClick,
}: {
  label: string;
  /** The pair's two player names, shown on separate lines. */
  names: [string, string];
  /** The pair's running VP total, or null when not yet on the leaderboard. */
  total: number | null;
  stationary: boolean;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <DrawChip
      heading={label}
      total={total == null ? null : total.toFixed(2)}
      selected={selected}
      locked={stationary}
      onClick={onClick}
    >
      {names.map((n, i) => (
        <div key={i} className="text-sm text-gray-800">
          {n}
        </div>
      ))}
      {stationary && (
        <span className="mt-1 inline-block rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-950">
          Stationary
        </span>
      )}
    </DrawChip>
  );
}
