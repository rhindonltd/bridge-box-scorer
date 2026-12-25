"use client";

import { useRouter } from "next/navigation";
import useSWR from "swr";
import { ExportDirectorSection } from "@/app/game/[gameId]/export/ExportDirectorSection";
import { ExportGamePage } from "@/app/game/[gameId]/export/ExportGamePage";
import { useIsDirector } from "@/hooks/use-is-director";
import { fetcher } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";
import type { Club } from "@/db/system/schema";

/**
 * Container for the export page of a finalised game: routes each download to
 * its page. A director's device also gets the USEBIO download, the
 * club-details warning and the director-only actions.
 */
export function ExportGame({ gameId }: { gameId: string }) {
  const router = useRouter();
  const isDirector = useIsDirector(gameId);

  const { data: clubData } = useSWR<{ club: Club | null }>(
    swrKeys.club(),
    fetcher,
  );
  const club = clubData?.club ?? null;
  const clubKnown = clubData !== undefined;
  const clubConfigured = !!club?.name?.trim() && !!club?.clubNumber?.trim();

  return (
    <ExportGamePage
      onDownloadUsebioClick={
        isDirector
          ? () => router.push(`/game/${gameId}/export/download-usebio`)
          : undefined
      }
      onDownloadPbnClick={() =>
        router.push(`/game/${gameId}/export/download-pbn`)
      }
      showClubWarning={isDirector && clubKnown && !clubConfigured}
      directorSection={
        isDirector ? <ExportDirectorSection gameId={gameId} /> : undefined
      }
    />
  );
}
