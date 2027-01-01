"use client";

import { createContext, useContext, ReactNode } from "react";
import {
  DirectionalLeaderboard,
  OverallScoreAndParticipant,
} from "@/model/leaderboard";
import { useRequiredGame } from "@/context/GameContext";
import { useLiveGameData } from "@/hooks/use-live-game-data";
import { fetcher } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";

/**
 * One leaderboard "view" as delivered in a snapshot: the pooled ranking, plus —
 * for a two-winner pairs event — an optional NS/EW split (`directional`) the
 * room display renders as two side-by-side rankings.
 */
export type LeaderboardView = OverallScoreAndParticipant & {
  directional?: DirectionalLeaderboard;
};

export type SectionLeaderboard = LeaderboardView & {
  section: string;
};

export interface LeaderboardSnapshot {
  // Null when the director has turned off the combined overall ranking for a
  // multi-section event (sections stay separate).
  leaderboard: LeaderboardView | null;
  sections: SectionLeaderboard[];
}

interface LeaderboardContextType {
  leaderboard: LeaderboardView | null;
  sections: SectionLeaderboard[];
  isLoading: boolean;
  /**
   * The server could not give the standings (the game is gone, or scoring
   * failed), as opposed to there being none yet. Nothing shows it today.
   */
  failed: boolean;
}

const LeaderboardContext = createContext<LeaderboardContextType | undefined>(
  undefined,
);

/**
 * The live leaderboard: `GET /api/games/[gameId]/leaderboard`, asked again
 * whenever the game's results change (see `useLiveGameData`).
 */
export function LeaderboardProvider({ children }: { children: ReactNode }) {
  const { game } = useRequiredGame();
  const gameId = game.gameId;
  const { data, error, isLoading } = useLiveGameData<LeaderboardSnapshot>(
    gameId,
    swrKeys.leaderboard(gameId),
    fetcher,
  );

  return (
    <LeaderboardContext.Provider
      value={{
        leaderboard: data?.leaderboard ?? null,
        sections: data?.sections ?? [],
        isLoading,
        failed: error !== undefined,
      }}
    >
      {children}
    </LeaderboardContext.Provider>
  );
}

export function useLeaderboardContext(): LeaderboardContextType {
  const ctx = useContext(LeaderboardContext);
  if (!ctx) {
    throw new Error(
      "useLeaderboardContext must be used within a LeaderboardProvider",
    );
  }
  return ctx;
}
