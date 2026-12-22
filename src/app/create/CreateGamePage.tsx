"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createGame } from "@/lib/client/game";
import { PageLayout } from "@/components/layout/PageLayout";
import { GameDetailsForm } from "@/components/game/GameDetailsForm";
import { useGameDetailsForm } from "@/components/game/use-game-details-form";

const DEFAULT_TABLES = 5;

/**
 * The details for a new game. New Game opens it directly, and saving it creates
 * the game and opens that game's Set Up Game menu. The fields and their rules
 * are shared with editing a game's details ({@link GameDetailsForm}).
 */
export function CreateGamePage() {
  const form = useGameDetailsForm();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const router = useRouter();

  async function handleCreate() {
    // A missing date, event name or director is highlighted in red and nothing
    // is created.
    if (!form.validate()) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const created = await createGame({
        ...form.details,
        sectionName: "",
        tables: DEFAULT_TABLES,
      });
      router.replace(`/game/${created.gameId}/create`);
    } catch (err) {
      console.error("Failed to create game:", err);
      setError("Failed to create game. Please try again.");
      setIsSubmitting(false);
    }
  }

  return (
    <PageLayout
      headerTitle="Game Details"
      // Back returns to where New Game was tapped (or the list of games not
      // yet started).
      backFallbackHref="/create"
      actions={
        <button
          type="submit"
          form="create-game-form"
          disabled={isSubmitting}
          className="w-full py-3.5 text-lg font-semibold bg-blue-600 text-white rounded-xl hover:bg-blue-700 active:scale-[0.98] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {isSubmitting ? "Creating..." : "Create Game"}
        </button>
      }
    >
      <GameDetailsForm
        form={form}
        formId="create-game-form"
        onSubmit={handleCreate}
        error={error}
      />
    </PageLayout>
  );
}
