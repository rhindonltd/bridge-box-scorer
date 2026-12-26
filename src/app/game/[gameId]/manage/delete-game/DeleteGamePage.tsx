"use client";

import { useState } from "react";
import { useRequiredGame } from "@/context/GameContext";
import { clearDirectorToken } from "@/lib/client/director-token";
import { apiRequest, userMessage } from "@/lib/client/api-request";
import { GamePageLayout } from "@/components/layout/GamePageLayout";
import Button from "@/components/common/Button";

interface DeleteGamePageProps {
  onGameDeleted: () => void;
  onCancel: () => void;
  /**
   * Opened from the game setup menu, whose screens have no hamburger: the
   * page then leaves out the manage screens' header menu too.
   */
  fromSetup?: boolean;
}

export function DeleteGamePage({
  onGameDeleted,
  onCancel,
  fromSetup = false,
}: DeleteGamePageProps) {
  const { game } = useRequiredGame();

  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setDeleting(true);
    setError(null);

    try {
      await apiRequest(`/api/games/${game.gameId}/delete`, {
        method: "DELETE",
        asDirectorOf: game.gameId,
        errorMessage: "Failed to delete game",
      });
      clearDirectorToken(game.gameId);
      onGameDeleted();
    } catch (err) {
      setError(userMessage(err));
      setDeleting(false);
    }
  }

  function handleCancel() {
    onCancel();
  }

  return (
    <GamePageLayout
      headerTitle="Delete Game"
      centerContent={true}
      backAction={onCancel}
      hideHeaderMenu={fromSetup}
      actions={
        <div className="flex flex-col gap-3 pt-4">
          <Button variant="danger" onClick={handleDelete} disabled={deleting}>
            {deleting ? "Deleting..." : "Yes, Delete Game"}
          </Button>

          <Button
            variant="secondary"
            onClick={handleCancel}
            disabled={deleting}
          >
            Cancel
          </Button>
        </div>
      }
    >
      {/* Confirmation content */}
      <div className="flex-1 flex flex-col items-center justify-center px-6">
        <div className="max-w-sm w-full text-center space-y-6">
          <p className="text-lg text-gray-900">
            Are you sure you want to delete <strong>{game.eventName}</strong>?
          </p>
          <p className="text-base text-gray-600">
            This will permanently remove all results, scores, and game data.
            This action cannot be undone.
          </p>

          {error && (
            <p role="alert" className="text-red-600 text-base">
              {error}
            </p>
          )}
        </div>
      </div>
    </GamePageLayout>
  );
}
