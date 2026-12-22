"use client";
import { useState } from "react";
import { useRequiredGame } from "@/context/GameContext";
import { useSections } from "@/hooks/sections";
import { GamePageLayout } from "@/components/layout/GamePageLayout";
import { GameDetailsForm } from "@/components/game/GameDetailsForm";
import { useGameDetailsForm } from "@/components/game/use-game-details-form";
import { updateEventDetails } from "@/lib/client/game";
import { eventDay } from "@/model/event-date";
import { eventTypeChoiceOf, splitScoring } from "@/model/event-type-choice";

interface Props {
  /** Leave the edit screen (back arrow / after a save), returning to setup. */
  onDone: () => void;
}

/**
 * Director screen to review and adjust a game's details after creation: the
 * same fields, with the same rules, as the create form ({@link
 * GameDetailsForm}), prefilled from the already-created game. That includes the
 * event date and BridgeWebs event. Reached by the back arrow on the setup
 * views.
 *
 * Changing the event type or scoring is a structural change that can invalidate
 * a movement already chosen for the section, so if a movement is selected the
 * director is asked to confirm; on confirm the movement is cleared server-side
 * and they re-pick one that fits.
 */
export function EditEventDetailsPage({ onDone }: Props) {
  const { game, mutateGame } = useRequiredGame();
  const initialScoring = splitScoring(game.scoringType);
  const form = useGameDetailsForm({
    eventDate: eventDay(game.eventDate),
    eventName: game.eventName,
    director: game.director ?? "",
    eventType: eventTypeChoiceOf(game.gameType, game.eventFormat),
    pairsScoring: initialScoring.pairsScoring,
    teamsScoring: initialScoring.teamsScoring,
    leadCardRequired: game.leadCardRequired,
    handEntryEnabled: game.handEntryEnabled,
    bridgewebsEventId: game.bridgewebsEventId ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { details } = form;
  // Whether the chosen type/scoring differs from what the game was created with
  // — a structural change that would clear a movement already selected.
  const structuralChange =
    details.gameType !== game.gameType ||
    details.eventFormat !== game.eventFormat ||
    details.scoringType !== game.scoringType;
  // A movement is chosen per section, so check the sections as well as the
  // game's own copy.
  const { sections } = useSections(game.gameId);
  const hasMovement =
    game.selectedMovement != null ||
    sections.some((s) => s.selectedMovement != null);

  async function handleSave() {
    if (saving) return;
    // A missing date, event name or director is highlighted in red and nothing
    // is saved.
    if (!form.validate()) return;
    // A structural change clears a chosen movement — confirm first so the
    // director doesn't lose it unknowingly.
    if (structuralChange && hasMovement) {
      const ok = window.confirm(
        "Changing the event type or scoring will clear the movement you've selected, so you'll need to pick a new one. Continue?",
      );
      if (!ok) return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateEventDetails(game.gameId, details);
      // Reflect the saved values locally; the server also broadcasts the fresh
      // game row to every device.
      mutateGame(
        {
          ...game,
          ...details,
          selectedMovement: structuralChange ? null : game.selectedMovement,
        },
        false,
      );
      onDone();
    } catch {
      setError("Could not save the event details. Please try again.");
      setSaving(false);
    }
  }

  return (
    <GamePageLayout
      headerTitle="Game Details"
      backAction={onDone}
      actions={
        <button
          type="submit"
          form="edit-event-details-form"
          disabled={saving}
          className="w-full py-3.5 text-lg font-semibold bg-blue-600 text-white rounded-xl hover:bg-blue-700 active:scale-[0.98] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save"}
        </button>
      }
    >
      <GameDetailsForm
        form={form}
        formId="edit-event-details-form"
        onSubmit={handleSave}
        error={error}
      >
        {structuralChange && hasMovement && (
          <p className="text-sm text-amber-700">
            Changing the event type or scoring will clear the movement you have
            selected.
          </p>
        )}
      </GameDetailsForm>
    </GamePageLayout>
  );
}
