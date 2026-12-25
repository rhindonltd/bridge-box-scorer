"use client";

import { DownloadUsebioPage } from "@/app/game/[gameId]/export/download-usebio/DownloadUsebioPage";
import { useParams } from "next/navigation";
import { useBackNavigation } from "@/hooks/use-back-navigation";
import { DirectorGuard } from "@/app/game/[gameId]/manage/DirectorGuard";
import { FinalisedGuard } from "@/app/game/[gameId]/export/FinalisedGuard";

export default function DownloadUsebioRoute() {
  const params = useParams<{ gameId: string }>();
  const gameId = params.gameId;
  // Pop back to the export page (see the PBN route for why not replace).
  const { onBack } = useBackNavigation(`/game/${gameId}/export`);
  // The USEBIO file carries players' EBU numbers, so it is director-only
  // (also enforced by the API) and needs a finalised game.
  return (
    <DirectorGuard gameId={gameId}>
      <FinalisedGuard gameId={gameId}>
        <DownloadUsebioPage onUsebioDownloaded={onBack} onCancel={onBack} />
      </FinalisedGuard>
    </DirectorGuard>
  );
}
