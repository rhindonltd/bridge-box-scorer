"use client";

import { useState, type ReactNode } from "react";
import Button from "@/components/common/Button";

/**
 * The pieces shared by the Swiss Pairs and Swiss Teams draw reviews: the
 * full-screen layout, a card for one table or match, a tappable pair/team chip,
 * and the "tap two to swap" selection.
 */

/**
 * The review screen: a "Round N — review draw" header, a scrolling body (an
 * intro, any advisories, the cards, a commit error) and a Cancel / OK footer.
 * OK shows "Saving…" while the commit is in flight.
 */
export function DrawReviewLayout({
  testId,
  roundNumber,
  intro,
  advisories,
  error,
  committing,
  confirmDisabled,
  onCancel,
  onConfirm,
  children,
}: {
  testId: string;
  roundNumber: number;
  intro: ReactNode;
  /** Warnings about the draw as it stands, or null when there are none. */
  advisories: ReactNode;
  error: string | null;
  committing: boolean;
  confirmDisabled: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid={testId}>
      <div className="shrink-0 border-b border-gray-200 bg-gray-100 px-4 py-3 text-center font-semibold text-gray-800">
        Round {roundNumber} — review draw
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl px-4 pb-4 pt-4">
          <p className="mb-3 text-sm text-gray-600">{intro}</p>

          {advisories != null && (
            <div
              className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800"
              role="status"
              data-testid="draw-advisories"
            >
              {advisories}
            </div>
          )}

          <div className="flex flex-col gap-3">{children}</div>

          {error && (
            <p
              className="mt-3 text-sm font-medium text-red-700"
              role="alert"
              data-testid="draw-error"
            >
              {error}
            </p>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-gray-200 p-2">
        <div className="mx-auto flex w-full max-w-2xl gap-3">
          <Button
            variant="secondary"
            onClick={onCancel}
            disabled={committing}
            data-testid="draw-cancel"
          >
            Cancel
          </Button>
          <Button
            onClick={onConfirm}
            disabled={committing || confirmDisabled}
            data-testid="draw-confirm"
          >
            {committing ? "Saving…" : "OK"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * One table or match in the draw: its title and two chips side by side. A
 * card the director should check (a repeat or a stationary conflict) gets an
 * amber outline and a badge saying why.
 */
export function DrawCard({
  testId,
  title,
  problem,
  children,
}: {
  testId: string;
  title: ReactNode;
  /** The badge text when this card needs checking, otherwise null. */
  problem: string | null;
  children: ReactNode;
}) {
  return (
    <div
      data-testid={testId}
      data-problem={problem ? "true" : undefined}
      className={`rounded-xl border bg-white p-3 shadow-sm ${
        problem ? "border-amber-400 ring-2 ring-amber-400" : "border-gray-200"
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-gray-500">{title}</span>
        {problem && (
          <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-950">
            {problem}
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">{children}</div>
    </div>
  );
}

/**
 * A tappable pair or team: a grey band with its label and running VP total,
 * then its names. Tapping selects it for a swap. A `locked` chip (a stationary
 * pair) is amber and can't be selected.
 */
export function DrawChip({
  heading,
  total,
  selected,
  locked = false,
  onClick,
  children,
}: {
  heading: ReactNode;
  /** The running total, already formatted, or null before any results. */
  total: string | null;
  selected: boolean;
  locked?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const base =
    "relative overflow-hidden rounded-lg border text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";
  const stateClasses = locked
    ? "border-amber-400 bg-amber-50 ring-2 ring-amber-400 cursor-default"
    : selected
      ? "border-blue-500 bg-blue-50 ring-1 ring-blue-400"
      : "border-gray-200 bg-gray-50 hover:bg-gray-100";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={locked}
      aria-pressed={locked ? undefined : selected}
      className={`${base} ${stateClasses}`}
    >
      <div className="flex items-baseline justify-between gap-2 bg-gray-200 px-2 py-1">
        <span className="text-xs font-semibold text-gray-600">{heading}</span>
        {total != null && (
          <span className="text-xs font-medium text-gray-600 tabular-nums">
            {total} VP
          </span>
        )}
      </div>
      <div className="px-2 py-1.5">{children}</div>
    </button>
  );
}

/**
 * "Tap two to swap": the first tap selects, tapping it again deselects, and a
 * tap on another calls `onSwap` with both and clears the selection.
 */
export function useSwapPicker<Id>(onSwap: (first: Id, second: Id) => void) {
  const [selected, setSelected] = useState<Id | null>(null);
  function pick(id: Id) {
    if (selected == null) {
      setSelected(id);
      return;
    }
    if (selected === id) {
      setSelected(null);
      return;
    }
    onSwap(selected, id);
    setSelected(null);
  }
  return { selected, pick, clear: () => setSelected(null) };
}
