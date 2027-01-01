"use client";

import { useBackNavigation } from "@/hooks/use-back-navigation";
import { TeamsRosterPage } from "@/app/game/[gameId]/manage/teams/TeamsRosterPage";
import { directorFetcher, unwrapFetcher } from "@/lib/client/fetcher";
import {
  setParticipantStanding,
  type StandingChange,
} from "@/lib/client/standings";
import { ChangeDeviceView } from "@/app/game/[gameId]/play/[initialSeat]/ChangeDeviceView";
import { swrKeys } from "@/swr/swr-keys";
import { useSections } from "@/hooks/use-sections";
import { useLiveGameData } from "@/hooks/use-live-game-data";
import { FullScreenSpinner } from "@/components/common/Spinner";
import type { TeamRosterEntry } from "@/db/games/queries/find-teams-roster";

/**
 * Container for the director's "Teams" roster: loads every team's standing and
 * wires the standing change. The roster is an HTTP resource, but other devices
 * change it (a substitute joining a team, a late team seating), so it is read
 * again whenever the seating changes (`game:changed`, topic `participants`)
 * and on reconnect, to never show a stale status.
 */
const ROSTER_TOPICS = ["participants"] as const;
export function TeamsRoster({ gameId }: { gameId: string }) {
  // Pop back to the menu rather than pushing it again: a push would add a
  // second menu entry, and the browser back button would then loop between the
  // menu and this screen.
  const { onBack } = useBackNavigation(`/game/${gameId}/manage`);
  const rosterKey = swrKeys.teamsRoster(gameId);

  const {
    data: roster,
    isLoading,
    mutate,
  } = useLiveGameData<TeamRosterEntry[]>(
    gameId,
    rosterKey,
    unwrapFetcher<TeamRosterEntry[]>("roster", directorFetcher(gameId)),
    { topics: ROSTER_TOPICS },
  );

  const { sections } = useSections(gameId);
  const sectionLabels = Object.fromEntries(
    sections.map((s) => [s.section, s.label]),
  );

  if (isLoading) {
    return <FullScreenSpinner />;
  }

  async function onChangeStanding(
    seat: string,
    change: StandingChange,
  ): Promise<void> {
    await setParticipantStanding(gameId, seat, change);
    await mutate();
  }

  return (
    <TeamsRosterPage
      onBack={onBack}
      roster={roster ?? []}
      sectionLabels={sectionLabels}
      onChangeStanding={onChangeStanding}
      // A pair whose device has died can't start "Change device" themselves, so
      // the director mints the same code for them.
      renderMoveDevicePanel={(seat) => (
        <ChangeDeviceView gameId={gameId} seat={seat} byDirector />
      )}
    />
  );
}
