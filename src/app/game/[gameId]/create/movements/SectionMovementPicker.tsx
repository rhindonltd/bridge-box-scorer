"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/client/fetcher";
import {
  CatalogMovementSummary,
  RecommendedMovement,
  recommendMovements,
} from "@/modules/movement-catalog";
import { RecommendedMovementCard } from "@/app/game/[gameId]/create/movements/RecommendedMovementCard";
import { SelectedMovement } from "@/model/selected-movement";
import { saveSectionMovement } from "@/lib/client/sections";
import { errorMessage } from "@/lib/client/error-message";
import {
  groupByBoardsPerPair,
  movementMatchesSelection,
} from "./movement-recommendations";
import { MovementPreviewDialog } from "./MovementPreviewDialog";
import { TeamsMovementPicker } from "./TeamsMovementPicker";
import { SwissSetupForm } from "./SwissSetupForm";
import { SwissTeamsSetupForm } from "./SwissTeamsSetupForm";
import type {
  SwissMovementSpec,
  SwissTeamsMovementSpec,
} from "@/model/selected-movement";
import type { GameType, GameFormat } from "@/model/game-types";

interface Props {
  gameId: string;
  section: string;
  /** The section's table count — movements are sized to it. */
  tables: number;
  /**
   * The movement currently persisted for this section (null until one is
   * chosen). Used to highlight the matching recommendation card so the
   * director can see their current choice.
   */
  selectedMovement?: SelectedMovement | null;
  /**
   * Whether the game has more than one section. When false, the "Section X"
   * sub-heading is omitted since there's no section distinction to show.
   */
  multiSection?: boolean;
  /**
   * Return control to the caller (e.g. back to the sections list). When
   * omitted, the picker is the root view (single-section setup) and no back
   * control is shown. Also invoked after a movement is confirmed.
   */
  onDone?: () => void;
  /**
   * Invoked after a movement is successfully confirmed (in addition to
   * `onDone`). Lets the setup flow move on — e.g. back to the Tables step —
   * without adding a "Back to sections" control.
   */
  onSelected?: () => void;
  /**
   * When provided, show an "Add Section" button that converts a single-section
   * game into a multi-section one. Only meaningful for the single-section
   * setup case.
   */
  onAddSection?: () => void;
  /**
   * The game's structural format. A SWISS game shows only the Swiss setup (the
   * draw-as-you-go movement is the only option); a STANDARD game shows only the
   * normal movement recommendations. Defaults to STANDARD.
   */
  eventFormat?: GameFormat;
  /**
   * The game's event type. For a SWISS game this picks Swiss Teams (each
   * table's two pairs form a team) vs Swiss Pairs. Defaults to PAIRS.
   */
  gameType?: GameType;
}

/**
 * Per-section movement picker. The director browses the curated recommendations
 * for the section's table count (grouped by how many boards a pair plays), then
 * clicks one to open a popup showing its full table/round breakdown. From that
 * popup they either Close (dismiss without changing anything) or Select
 * — which persists it via SET_SECTION_MOVEMENT. Clicking a card only previews;
 * nothing is committed until the confirm button.
 */
export function SectionMovementPicker({
  gameId,
  section,
  tables,
  selectedMovement = null,
  multiSection = true,
  onDone,
  onSelected,
  onAddSection,
  eventFormat = "STANDARD",
  gameType = "PAIRS",
}: Props) {
  const isTeams = gameType === "TEAMS";
  const isSwiss = eventFormat === "SWISS";
  // Seeded specs for this table count, used to resolve a SPEC recommendation's
  // concrete id/type at selection time (recommendations reference specs by
  // name, not id).
  // A Teams (not Swiss Teams) game lists the teams library instead, so the
  // pairs specs are only fetched for a pairs game.
  const usesTeamsLibrary = isTeams && !isSwiss;
  const { data: pairMovements } = useSWR<CatalogMovementSummary[]>(
    usesTeamsLibrary ? null : `/api/movements/pairs/${tables}`,
    fetcher,
  );

  const recommendations = useMemo<RecommendedMovement[]>(
    () => recommendMovements(tables, pairMovements ?? []),
    [tables, pairMovements],
  );

  const groups = useMemo(
    () => groupByBoardsPerPair(recommendations),
    [recommendations],
  );

  // The movement being previewed in the popup. Selecting a card sets this; it
  // is only persisted once the director confirms with "Select".
  const [preview, setPreview] = useState<RecommendedMovement | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedSwiss =
    selectedMovement?.source === "SWISS" ? selectedMovement.swiss : null;
  const selectedSwissTeams =
    selectedMovement?.source === "SWISS_TEAMS"
      ? selectedMovement.swissTeams
      : null;

  async function handleConfirmSwiss(spec: SwissMovementSpec) {
    setSaving(true);
    try {
      await saveSectionMovement(gameId, section, {
        source: "SWISS",
        swiss: spec,
      });
      onDone?.();
      onSelected?.();
    } catch (err) {
      alert(errorMessage(err, "Failed to set movement"));
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmSwissTeams(spec: SwissTeamsMovementSpec) {
    setSaving(true);
    try {
      await saveSectionMovement(gameId, section, {
        source: "SWISS_TEAMS",
        swissTeams: spec,
      });
      onDone?.();
      onSelected?.();
    } catch (err) {
      alert(errorMessage(err, "Failed to set movement"));
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirm(movement: RecommendedMovement) {
    setSaving(true);
    try {
      const { specRef } = movement;
      await saveSectionMovement(
        gameId,
        section,
        specRef.source === "generated"
          ? { source: "MITCHELL", mitchell: specRef.spec }
          : {
              source: "SPEC",
              specId: specRef.id,
              boardsPerRound: movement.boardsPerRound,
            },
      );
      setPreview(null);
      onDone?.();
      onSelected?.();
    } catch (err) {
      alert(errorMessage(err, "Failed to set movement"));
    } finally {
      setSaving(false);
    }
  }

  return (
    // Rendered inside SetupGamePage's GamePageLayout (header + setup tabs), so
    // this view provides only its own content — no nested page header.
    // Fills the bounded height given by the setup layout: the header row and
    // Add Section banner stay pinned while only the recommendations scroll.
    <div className="flex h-full min-h-0 flex-col">
      {(onDone || multiSection) && (
        <div className="flex shrink-0 items-center gap-3 px-4 pt-4">
          {onDone && (
            <button
              type="button"
              onClick={onDone}
              className="text-sm font-medium text-blue-600 hover:underline"
            >
              ← Back to sections
            </button>
          )}
          {multiSection && (
            <h2 className="text-lg font-bold text-gray-800">
              Section {section}
            </h2>
          )}
        </div>
      )}

      {onAddSection && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5">
          <p className="text-sm text-amber-800">
            Running more than one section?
          </p>
          <button
            type="button"
            onClick={onAddSection}
            className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 text-sm font-semibold text-amber-950 hover:bg-amber-500 active:scale-[0.98] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
          >
            Add Section
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {isSwiss ? (
          // A Swiss game has no fixed movement to choose — the setup fields
          // (rounds, boards per round, odd-handling) are rendered directly on the
          // movement page rather than behind a card that opens a dialog.
          <div className="flex h-full min-h-0 flex-col">
            {isTeams ? (
              <SwissTeamsSetupForm
                teams={tables}
                initial={selectedSwissTeams}
                saving={saving}
                onConfirm={handleConfirmSwissTeams}
              />
            ) : (
              <SwissSetupForm
                tables={tables}
                initial={selectedSwiss}
                saving={saving}
                onConfirm={handleConfirmSwiss}
              />
            )}
          </div>
        ) : usesTeamsLibrary ? (
          <TeamsMovementPicker
            gameId={gameId}
            section={section}
            tables={tables}
            selectedMovement={selectedMovement}
            onSelected={() => {
              onDone?.();
              onSelected?.();
            }}
          />
        ) : (
          <div className="p-4">
            {groups.length === 0 ? (
              <p className="text-gray-500 text-sm italic px-1">
                No recommended movements are available for this table count yet.
              </p>
            ) : (
              <div className="space-y-4">
                {groups.map(({ boardsPerPair, movements }) => (
                  <section
                    key={boardsPerPair}
                    className="overflow-hidden rounded-xl border border-gray-200 bg-gray-50"
                  >
                    <h2 className="border-b border-gray-200 bg-gray-100 px-4 py-2 text-sm font-semibold uppercase tracking-wide text-gray-600">
                      {boardsPerPair} boards
                    </h2>
                    <div className="grid gap-3 p-3 md:grid-cols-2">
                      {movements.map((movement, index) => (
                        <RecommendedMovementCard
                          key={`${movement.source}-${movement.name}-${index}`}
                          movement={movement}
                          selected={movementMatchesSelection(
                            movement.specRef,
                            selectedMovement,
                          )}
                          onSelect={() => setPreview(movement)}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <MovementPreviewDialog
        movement={preview}
        saving={saving}
        onClose={() => {
          if (!saving) setPreview(null);
        }}
        onConfirm={handleConfirm}
      />
    </div>
  );
}
