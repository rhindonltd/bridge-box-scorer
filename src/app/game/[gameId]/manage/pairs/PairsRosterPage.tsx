"use client";

import { ReactNode, useState } from "react";
import { GamePageLayout } from "@/components/layout/GamePageLayout";
import type { RosterEntry } from "@/db/games/queries/find-game-roster";
import {
  ALL_SECTIONS,
  RosterSectionPills,
} from "@/app/game/[gameId]/manage/roster/RosterSectionPills";
import {
  RosterProvider,
  type PairsRosterActions,
  type StationaryControl,
} from "./roster/RosterContext";
import { SeatContainer } from "./roster/SeatContainer";
import { groupBySection } from "./roster/roster-layout";

export type {
  PairsRosterActions,
  StationaryControl,
  SubstitutionSaveOptions,
} from "./roster/RosterContext";

export interface PairsRosterPageProps extends PairsRosterActions {
  /** Header right-hand content — the play⇄manage switch on a director device. */
  headerRight?: ReactNode;
  /** Back to the manage menu. */
  onBack: () => void;
  /** Every pair in the game with its status. */
  roster: RosterEntry[];
  /**
   * Whether this is a PAIRS game. Gates the split=no NGS/Masterpoint warning on
   * a substitution row (teams credit the team, so it doesn't apply). Defaults
   * to true.
   */
  isPairs?: boolean;
  /**
   * Whether this is a Swiss Pairs game. A Swiss pair isn't pre-scheduled for
   * later rounds (it simply isn't drawn), so the board-pooled withdraw /
   * reinstate / AVE− choices don't apply; the director uses the full standing
   * editor instead (the same editor the Teams roster uses).
   */
  isSwiss?: boolean;
  /**
   * Each section's display name, keyed by section letter (e.g. A → "Red"). A
   * section with no entry shows its letter.
   */
  sectionLabels?: Record<string, string>;
  /** Swiss Pairs: the stationary toggle on each pair's row. Omit to hide it. */
  stationary?: StationaryControl;
}

/**
 * The director's "Pairs" roster (design §11): every pair in a board-pooled
 * pairs game with its current status. Most are Active; others show Withdrawn,
 * Late, Substituted, Without standing or Not arrived. Tapping a row opens the
 * actions for that pair — withdraw / reinstate, the AVE−/AVE+ vs Removed choice
 * for a late or withdrawn pair, or the split / eligibility / main-pair choices
 * for a substituted seat.
 *
 * The rows live in `./roster/`; this component lays out the sections and
 * provides the shared settings every row reads (see `RosterContext`).
 */
export function PairsRosterPage({
  headerRight,
  onBack,
  roster,
  isPairs = true,
  isSwiss = false,
  sectionLabels = {},
  stationary,
  ...actions
}: PairsRosterPageProps) {
  const [openSeat, setOpenSeat] = useState<string | null>(null);
  // Which section's pairs are shown; "ALL" shows every section. Defaults to
  // all so the whole roster is visible at a glance.
  const [section, setSection] = useState<string>(ALL_SECTIONS);

  // Group the roster into its sections. A single-section game has one group
  // and no pills.
  const groups = groupBySection(roster);
  const multiSection = groups.length > 1;
  const visible = multiSection
    ? groups.filter((g) => section === ALL_SECTIONS || g.section === section)
    : groups;

  const toggleSeat = (seat: string) =>
    setOpenSeat((s) => (s === seat ? null : seat));

  return (
    <RosterProvider
      value={{ ...actions, isPairs, isSwiss, stationary: stationary ?? null }}
    >
      <GamePageLayout
        headerTitle="Pairs"
        contentMode="scroll"
        backAction={onBack}
        headerRight={headerRight}
      >
        <div className="flex flex-col gap-4 px-6 pb-8 pt-6 max-w-sm w-full mx-auto">
          <p className="text-sm text-gray-600">
            Every pair in the game. Tap a pair to withdraw or reinstate it, or
            to choose how a late, withdrawn or substituted pair&rsquo;s boards
            score.
          </p>

          {/* Section pills (multi-section only): All + one per section, matching
            the table-setup screen. The container cards below filter to the
            chosen section. */}
          {multiSection && (
            <RosterSectionPills
              sections={groups.map((g) => g.section)}
              labels={sectionLabels}
              selected={section}
              onSelect={setSection}
            />
          )}

          {roster.length === 0 ? (
            <p className="text-sm text-gray-500">No pairs seated yet.</p>
          ) : (
            visible.map((group) => (
              <SectionContainer
                key={group.section}
                label={sectionLabels[group.section] ?? group.section}
                showHeader={multiSection}
              >
                {group.entries.map((entry) => (
                  <SeatContainer
                    key={entry.seat}
                    entry={entry}
                    open={openSeat === entry.seat}
                    onToggle={() => toggleSeat(entry.seat)}
                  />
                ))}
              </SectionContainer>
            ))
          )}
        </div>
      </GamePageLayout>
    </RosterProvider>
  );
}

/**
 * A labelled container holding one section's pairs. Mirrors the grey section
 * card on the table-setup screen. The header is hidden for a single-section
 * game (there is nothing to disambiguate).
 */
function SectionContainer({
  label,
  showHeader,
  children,
}: {
  /** The section's display name. */
  label: string;
  showHeader: boolean;
  children: ReactNode;
}) {
  const body = <ul className="flex flex-col gap-3">{children}</ul>;
  if (!showHeader) return body;
  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
      <h2 className="border-b border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700">
        {label}
      </h2>
      <div className="p-3">{body}</div>
    </section>
  );
}
