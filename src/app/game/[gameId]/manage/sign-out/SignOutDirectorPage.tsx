"use client";
import { useState } from "react";
import { useRequiredGame } from "@/context/GameContext";
import { signOutDirector } from "@/lib/client/director-token";
import { GamePageLayout } from "@/components/layout/GamePageLayout";
import Button from "@/components/common/Button";

interface SignOutDirectorPageProps {
  /** Called once this device is signed out of directing the game. */
  onSignedOut: () => void;
  onCancel: () => void;
  /**
   * Opened from the game setup menu, whose screens have no hamburger: the
   * page then leaves out the manage screens' header menu too.
   */
  fromSetup?: boolean;
}

/**
 * Asks a director to confirm signing this device out of directing the game,
 * then signs out. Getting back in needs the admin key or a share code from
 * another director, so the step is confirmed rather than done from the menu.
 */
export function SignOutDirectorPage({
  onSignedOut,
  onCancel,
  fromSetup = false,
}: SignOutDirectorPageProps) {
  const { game } = useRequiredGame();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    await signOutDirector(game.gameId);
    onSignedOut();
  }

  return (
    <GamePageLayout
      headerTitle="Sign Out"
      centerContent={true}
      backAction={onCancel}
      hideHeaderMenu={fromSetup}
      actions={
        <div className="flex flex-col gap-3 pt-4">
          <Button
            variant="dangerSoft"
            onClick={handleSignOut}
            disabled={signingOut}
          >
            {signingOut ? "Signing out…" : "Sign Out"}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={signingOut}>
            Cancel
          </Button>
        </div>
      }
    >
      <div className="flex-1 flex flex-col items-center justify-center px-6">
        <div className="max-w-sm w-full text-center space-y-6">
          <p className="text-lg text-gray-900">
            Sign out of directing <strong>{game.eventName}</strong> on this
            device?
          </p>
          <p className="text-base text-gray-600">
            The game and its results are not affected. To manage it on this
            device again you will need the admin key or a share code from
            another director.
          </p>
        </div>
      </div>
    </GamePageLayout>
  );
}
