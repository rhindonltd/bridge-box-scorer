"use client";

import { createContext, useContext, ReactNode } from "react";
import { BoardInstance, TeamTravellerMatch } from "@/model/participants";
import { Deal } from "@/model/common";
import { useRequiredGame } from "@/context/GameContext";
import { useLiveGameData } from "@/hooks/use-live-game-data";
import { useBoardDeal } from "@/hooks/use-board-deal";
import { participantFetcher, playerSeat } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";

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
 * One board's traveller: `GET .../boards/[n]/traveller` for its lines and
 * `GET .../boards/[n]/deal` for its hands (which this device may see only once
 * its pair has played the board), each asked again whenever the game's results
 * change (see `useLiveGameData`). Switching `boardNumber` reads the new board.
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
  const { data, isLoading } = useLiveGameData<TravellerSnapshot>(
    gameId,
    swrKeys.traveller(gameId, boardNumber, playerSeat(gameId)),
    participantFetcher(gameId),
  );
  const { deal, loading: dealLoading } = useBoardDeal(gameId, boardNumber);

  return (
    <TravellerContext.Provider
      value={{
        instances: data?.instances ?? [],
        // Until the lines are in, show no hands either.
        deal: data ? deal : null,
        teamMatches: data?.teamMatches ?? [],
        // Not ready until the hands have been answered too: a screen that
        // fills itself from the hands when it first renders would miss them.
        isLoading: isLoading || dealLoading,
      }}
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
