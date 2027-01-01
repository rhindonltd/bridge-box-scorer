"use client";

import {
  Assignment,
  ParticipantStanding,
  Seat,
  parseSeat,
} from "@/model/participants";
import type { Player } from "@/db/games/tables/players";

import { createContext, useContext, ReactNode, useMemo } from "react";

import { swrKeys } from "@/swr/swr-keys";
import { fetcher } from "@/lib/client/fetcher";
import { useLiveGameData } from "@/hooks/use-live-game-data";
import { usePairs } from "@/hooks/use-pairs";
import { PLAY_STATE_SWR_OPTIONS } from "@/swr/play-state-options";

/**
 * This seated pair's own identity, independent of any round: the two players
 * that sat down together, and which side (NS/EW) this seat plays. Sourced from
 * the participant record for the initial seat, so it is available in every play
 * state (before start, mid-round, sit-out, game complete).
 */
export interface SeatedPair {
  players: [Player, Player];
  side: "NS" | "EW";
  /**
   * This seat's current lifecycle standing (EBU §2.4). A seat whose occupant is
   * a §2.4.7 stand-in reads `WITHOUT_STANDING` — the signal the play-screen menu
   * uses to offer the "Handover" action. `undefined` while the pairs list is
   * still loading or for an older row with no standing.
   */
  standing?: ParticipantStanding["standing"];
}

/*
 * The play-state endpoint is keyed by `initialSeat` and, when a movement
 * exists, resolves the pair's movement-facing identity (its assignment id).
 * `initialSeat` is the stable identity of the pair (independent of the
 * movement); the assignment id only exists once a movement has been selected,
 * and is what movement-related features and traveller/leaderboard highlighting
 * key off. We read only `assignmentId` here (the full resolved play state —
 * phase, rounds, within-round position — is consumed by `usePlayFlow`, which
 * shares this same SWR key, so the fetch is deduped).
 */
interface PlayStateIdentity {
  assignmentId: string;
}

interface ContextType {
  assignment: Assignment | null;
  /**
   * This seat's own pair (its two players and side), or null while the pair
   * list is loading or if this seat has no participant record yet.
   */
  pair: SeatedPair | null;
  isLoading: boolean;
}

export const AssignmentContext = createContext<ContextType | undefined>(
  undefined,
);

const PLAY_STATE_TOPICS = ["game"] as const;
export function AssignmentProvider({
  gameId,
  initialSeat,
  children,
}: {
  gameId: string;
  initialSeat: Seat;
  children: ReactNode;
}) {
  const key = swrKeys.playState(gameId, initialSeat);

  /*
   * When no movement has been selected the play-state endpoint responds 404, so
   * `data` stays undefined and `assignment` resolves to null. That is the
   * expected "no assignment yet" state, so a 404 is not retried.
   */
  /*
   * The director can change the movement before the start, which re-derives
   * every pair's assignment id, so the play state is read again whenever the
   * game's setup changes (and on reconnect).
   */
  const { data, isLoading } = useLiveGameData<PlayStateIdentity>(
    gameId,
    key,
    fetcher,
    { topics: PLAY_STATE_TOPICS, config: PLAY_STATE_SWR_OPTIONS },
  );

  // This seat's own pair (its two players), independent of the movement/round.
  // The participants list is game-wide; we pick out this seat's row. It is
  // available before the game starts and in every play state.
  // Kept current as the seating changes (`usePairs`).
  const { data: pairsData } = usePairs(gameId);

  const assignment = useMemo<Assignment | null>(() => {
    if (!data?.assignmentId) {
      return null;
    }

    return { type: "PAIR", id: data.assignmentId };
  }, [data]);

  const pair = useMemo<SeatedPair | null>(() => {
    const mine = pairsData?.find((p) => p.initialSeat === initialSeat);
    if (!mine) {
      return null;
    }

    let side: "NS" | "EW";
    try {
      side = parseSeat(initialSeat).direction;
    } catch {
      return null;
    }

    return {
      players: [mine.player1, mine.player2],
      side,
      standing: mine.standing,
    };
  }, [pairsData, initialSeat]);

  return (
    <AssignmentContext.Provider
      value={{
        assignment,
        pair,
        isLoading,
      }}
    >
      {children}
    </AssignmentContext.Provider>
  );
}

export function useAssignment() {
  const ctx = useContext(AssignmentContext);

  if (!ctx) {
    throw new Error("useAssignment must be used within AssignmentProvider");
  }

  return ctx;
}
