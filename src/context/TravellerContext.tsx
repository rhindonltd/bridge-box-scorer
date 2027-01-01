"use client";

import { createContext, useContext, useState, ReactNode } from "react";
import { BoardInstance, TeamTravellerMatch } from "@/model/participants";
import { Deal } from "@/model/common";
import { SocketEvents } from "@/socket/socket-events";
import { useRequiredGame } from "@/context/GameContext";
import { useFeatureSnapshot } from "@/hooks/use-feature-snapshot";
import { useBoardDeal } from "@/hooks/use-board-deal";

interface TravellerSnapshot {
  instances: BoardInstance[];
  /**
   * Team-match framing for a teams game (open/closed rooms, team names, IMP
   * margin), or an empty array for a pairs game. Optional so an older/other
   * snapshot shape without it degrades to "no framing".
   */
  teamMatches?: TeamTravellerMatch[];
}

interface TravellerContextType {
  instances: BoardInstance[];
  /**
   * The board's deal (four hands), or null when none has been entered or this
   * device may not see it yet (a pair sees a board's hands once it has played
   * it; the director sees any).
   */
  deal: Deal | null;
  /** Team-match framing (teams games) or an empty array (pairs games). */
  teamMatches: TeamTravellerMatch[];
  isLoading: boolean;
}

const TravellerContext = createContext<TravellerContextType | undefined>(
  undefined,
);

/**
 * Feature-scoped provider for a single board's traveller. Parameterised by
 * `boardNumber`: when the viewer switches boards, the provider leaves the old
 * board's traveller room and requests/joins the new one. On mount (and on
 * reconnect) it requests the current instances via the acknowledged
 * `traveller:requestState` event (which joins the per-board room server-side),
 * then applies pushed `traveller:sync` snapshots on top. Leaves the room on
 * unmount / board switch so the server stops recomputing for it.
 */
export function TravellerProvider({
  boardNumber,
  children,
}: {
  boardNumber: number;
  children: ReactNode;
}) {
  const { game } = useRequiredGame();
  const gameId = game.gameId;

  // The board the currently-held instances belong to. Until a snapshot for the
  // active `boardNumber` has arrived, the view is loading. Tracking the loaded
  // board (rather than a synchronous `setLoading(true)` on board change) keeps
  // the effect free of cascading synchronous setState.
  const [loaded, setLoaded] = useState<{
    board: number;
    instances: BoardInstance[];
    teamMatches: TeamTravellerMatch[];
  } | null>(null);

  // The hands do not travel with the snapshot, which goes to every device in
  // the board's room. They come from their own request, asked again whenever
  // the board's results change.
  const {
    deal: dealFetched,
    loading: dealLoading,
    revalidate: refetchDeal,
  } = useBoardDeal(gameId, boardNumber);

  useFeatureSnapshot<TravellerSnapshot, TravellerSnapshot>({
    requestEvent: SocketEvents.REQUEST_STATE_TRAVELLER,
    syncEvent: SocketEvents.TRAVELLER_SYNC,
    leaveEvent: SocketEvents.LEAVE_TRAVELLER,
    params: { gameId, boardNumber },
    apply: (data) => {
      if (!data) return;
      setLoaded({
        board: boardNumber,
        instances: data.instances,
        teamMatches: data.teamMatches ?? [],
      });
      refetchDeal();
    },
  });

  const isForCurrentBoard = loaded?.board === boardNumber;
  const instances = isForCurrentBoard ? loaded!.instances : [];
  const deal = isForCurrentBoard ? dealFetched : null;
  const teamMatches = isForCurrentBoard ? loaded!.teamMatches : [];
  // Not ready until the hands have been answered for too: a screen that fills
  // itself from the hands when it first renders would otherwise miss them.
  const isLoading = !isForCurrentBoard || dealLoading;

  return (
    <TravellerContext.Provider
      value={{ instances, deal, teamMatches, isLoading }}
    >
      {children}
    </TravellerContext.Provider>
  );
}

export function useTravellerContext(): TravellerContextType {
  const ctx = useContext(TravellerContext);
  if (!ctx) {
    throw new Error(
      "useTravellerContext must be used within a TravellerProvider",
    );
  }
  return ctx;
}
