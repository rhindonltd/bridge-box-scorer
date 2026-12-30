"use client";

import type { SwissPairId } from "@/modules/swiss";
import { shortPairLabel, type PairNameLookup } from "./swiss-draw-names";

export interface HalfMatchCardProps {
  /** The table the anchor pair plays the whole round at. */
  anchorTable: number;
  /** The three pairs of the group. */
  group: {
    anchor: SwissPairId;
    halfOneOpponent: SwissPairId;
    halfTwoOpponent: SwissPairId;
  };
  /** Each pair's two name lines. */
  nameLines: PairNameLookup;
}

/**
 * The read-only "2 half matches" group of an odd Swiss Pairs round: the anchor
 * pair plays the whole round at one table, against one opponent in the first
 * half and another in the second.
 */
export function HalfMatchCard({
  anchorTable,
  group,
  nameLines,
}: HalfMatchCardProps) {
  const label = (id: SwissPairId) => shortPairLabel(id, nameLines(id));
  return (
    <div
      data-testid="draw-half-match"
      className="rounded-xl border border-indigo-300 bg-indigo-50 p-3"
    >
      <div className="-mx-3 -mt-3 mb-2 rounded-t-xl bg-indigo-200 px-3 py-1.5">
        <span className="text-xs font-semibold text-indigo-900">
          2 half matches — table {anchorTable}
        </span>
      </div>
      <p className="mb-2 text-xs text-indigo-800">
        {label(group.anchor)} plays the whole round at table {anchorTable}:{" "}
        {label(group.halfOneOpponent)} in the first half, then{" "}
        {label(group.halfTwoOpponent)} swaps in for the second half.
      </p>
      <div className="flex flex-col gap-1.5">
        <HalfMatchRow
          role="Anchor (plays both halves)"
          names={nameLines(group.anchor)}
        />
        <HalfMatchRow
          role="First half"
          names={nameLines(group.halfOneOpponent)}
        />
        <HalfMatchRow
          role="Second half"
          names={nameLines(group.halfTwoOpponent)}
        />
      </div>
    </div>
  );
}

/** One read-only pair row within the half-match card: a role label + names. */
function HalfMatchRow({
  role,
  names,
}: {
  role: string;
  names: [string, string];
}) {
  return (
    <div className="rounded-lg border border-indigo-200 bg-white px-2 py-1.5">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-indigo-500">
        {role}
      </div>
      {names.map((n, i) => (
        <div key={i} className="text-sm text-gray-800">
          {n}
        </div>
      ))}
    </div>
  );
}
