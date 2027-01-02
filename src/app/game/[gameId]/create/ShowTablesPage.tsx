"use client";

import { useState } from "react";
import DirectorTableControls, {
  DirectorTable,
} from "@/app/game/[gameId]/create/DirectorTableControls";
import { DirectorTableModal } from "@/app/game/[gameId]/create/DirectorTableModal";
import { SectionTablesHeader } from "@/app/game/[gameId]/create/SectionTablesHeader";
import { GamePageLayout } from "@/components/layout/GamePageLayout";
import { useSetupSections } from "@/components/sections/use-setup-sections";
import { useCombinedRanking } from "@/app/game/[gameId]/create/use-combined-ranking";
import { useRequiredGame } from "@/context/GameContext";
import { CombinedRankingRow } from "./CombinedRankingRow";
import { SectionMovementNotice } from "./SectionMovementNotice";
import { useDirectorTables } from "./use-director-tables";
import { useExpectedLateSeats } from "./use-expected-late-seats";
import { useSectionTableActions } from "./use-section-table-actions";
import { useTableSeatActions } from "./use-table-seat-actions";

type Props = {
  /** Back-arrow action — returns to the create form. Omit to hide the arrow. */
  backAction?: () => void;
};

/**
 * The director's Tables screen during setup: one section at a time (picked
 * with the pills), its table count, and a card per table showing who is
 * seated. Tapping a table opens a dialog to evict a pair, mark an empty seat
 * expected late, or (Swiss) mark a pair stationary.
 *
 * The data and actions live in the `use-*` hooks beside this file; this
 * component lays them out.
 */
export function ShowTablesPage({ backAction }: Props) {
  const { game } = useRequiredGame();
  const gameId = game.gameId;

  const { sections, selected, setSelected, pills, modal } = useSetupSections(
    gameId,
    // Swiss is single-section at any time.
    { allowAddSection: game.eventFormat !== "SWISS" },
  );
  const currentSection = sections.find((s) => s.section === selected);
  // Several sections bring the per-section rename/delete controls and the
  // combined-ranking choice; a single section has nothing to choose between.
  const multiSection = sections.length > 1;

  const { combined, setCombined } = useCombinedRanking(gameId);
  const { expectedLateSeats, toggleExpectedLate } =
    useExpectedLateSeats(gameId);
  const { tables, movementMismatch, movementName } = useDirectorTables(
    gameId,
    currentSection,
    expectedLateSeats,
  );
  const { resizeSection, renameSectionLabel, removeSection } =
    useSectionTableActions(gameId, sections, setSelected);

  // The table whose management dialog is open, or null.
  const [openTable, setOpenTable] = useState<DirectorTable | null>(null);
  const { isSwiss, evict, toggleStationary } = useTableSeatActions(
    gameId,
    currentSection,
    () => setOpenTable(null),
  );

  return (
    <GamePageLayout
      headerTitle="Tables"
      backAction={backAction}
      hideBack={!backAction}
    >
      <div className="flex h-full min-h-0 flex-col">
        <SectionMovementNotice
          mismatch={movementMismatch}
          movementName={movementName}
        />

        {/* Section pills pick which section is shown, pinned in a grey bar
            (matching the Movement step). */}
        <div className="flex shrink-0 justify-center border-b border-gray-200 bg-gray-50 px-4 py-3">
          {pills}
        </div>

        {multiSection && (
          <CombinedRankingRow combined={combined} onChange={setCombined} />
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {currentSection && (
            // Light-grey card with a "{n} tables" header that carries the
            // +/- stepper — mirroring the movement picker's "{n} boards"
            // grouping card.
            <section className="overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
              <SectionTablesHeader
                section={currentSection.section}
                label={currentSection.label}
                tables={currentSection.tables}
                multiSection={multiSection}
                onResize={(t) => resizeSection(currentSection.section, t)}
                onRename={(label) =>
                  renameSectionLabel(currentSection.section, label)
                }
                onDelete={() => removeSection(currentSection.section)}
              />
              <div className="p-3">
                <DirectorTableControls
                  tables={tables}
                  onOpenTable={setOpenTable}
                />
              </div>
            </section>
          )}
        </div>
      </div>
      {modal}
      {/* Resolve the live table from the current `tables` (rebuilt on evict /
          stationary changes) so the dialog stays in sync; it closes if the
          table no longer exists. */}
      <DirectorTableModal
        table={
          openTable
            ? (tables.find((t) => t.tableNumber === openTable.tableNumber) ??
              null)
            : null
        }
        isSwiss={isSwiss}
        onEvict={evict}
        onToggleStationary={toggleStationary}
        onToggleExpectedLate={toggleExpectedLate}
        onClose={() => setOpenTable(null)}
      />
    </GamePageLayout>
  );
}
