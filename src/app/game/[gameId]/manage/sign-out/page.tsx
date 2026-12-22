"use client";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useRequiredGame } from "@/context/GameContext";
import { useBackNavigation } from "@/hooks/use-back-navigation";
import { SignOutDirectorPage } from "@/app/game/[gameId]/manage/sign-out/SignOutDirectorPage";

export default function SignOutDirectorRoute() {
  return (
    // The page reads the `?from=` search param.
    <Suspense>
      <SignOutDirector />
    </Suspense>
  );
}

function SignOutDirector() {
  const router = useRouter();
  const fromSetup = useSearchParams().get("from") === "setup";
  const { game } = useRequiredGame();
  // Cancelling returns to the screen the director came from. With nothing to
  // return to (a reload, or a direct link) it goes to the game's menu.
  const { onBack } = useBackNavigation(
    fromSetup ? `/game/${game.gameId}/create` : `/game/${game.gameId}/manage`,
  );
  return (
    <SignOutDirectorPage
      // Every screen of this game now needs director access, so go home.
      onSignedOut={() => router.replace("/")}
      onCancel={onBack}
      fromSetup={fromSetup}
    />
  );
}
