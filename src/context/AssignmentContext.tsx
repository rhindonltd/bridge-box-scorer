"use client";

import {
  Assignment,
  Pair,
  ParticipantStanding,
  Seat,
  parseSeat,
} from "@/model/participants";
import type { Player } from "@/db/games/tables/players";

import { createContext, useContext, ReactNode, useMemo } from "react";

import useSWR from "swr";
import { SocketEvents } from "@/socket/socket-events";
import { swrKeys } from "@/swr/swr-keys";
import { fetcher } from "@/lib/client/fetcher";
import { useSocketRevalidate } from "@/hooks/use-socket-revalidate";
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

/**
 * Unwrap the `{ pairs }` envelope the participants endpoint returns into a bare
 * `Pair[]`. This MUST match the shape every other consumer of
 * `swrKeys.pairs(gameId)` stores (SelectSeatPage, ShowTablesPage, and the
 * PARTICIPANTS socket sync all use the array): they share one SWR cache key, so
 * a provider that stored the raw `{ pairs }` object instead would poison the
 * cache for a sibling that iterates it (`for (const p of data ?? [])` throws
 * "… is not iterable" because `?? []` can't rescue a non-null object).
 */
async function pairsFetcher(url: string): Promise<Pair[]> {
  const response: { pairs: Pair[] } = await fetcher(url);
  return response.pairs;
}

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

  // This pair's section, derived from its (section-qualified) initial seat.
  const mySection = useMemo(() => {
    try {
      return parseSeat(initialSeat).section;
    } catch {
      return null;
    }
  }, [initialSeat]);

  /*
   * When no movement has been selected the play-state endpoint responds 404, so
   * `data` stays undefined and `assignment` resolves to null. That is the
   * expected "no assignment yet" state, so a 404 is not retried.
   */
  const { data, isLoading } = useSWR<PlayStateIdentity>(
    key,
    fetcher,
    PLAY_STATE_SWR_OPTIONS,
  );

  // This seat's own pair (its two players), independent of the movement/round.
  // The participants list is game-wide; we pick out this seat's row. It is
  // available before the game starts and in every play state.
  const pairsKey = swrKeys.pairs(gameId);
  const { data: pairsData } = useSWR<Pair[]>(pairsKey, pairsFetcher);

  /*
   * The director can change the movement mid-session, which re-derives every
   * pair's assignment id. Revalidate the play state whenever the game updates
   * (and on reconnect) so the assignment id stays in sync. A section-scoped
   * update only concerns this pair when it names this pair's section (the
   * server also scopes the emit to the section room, so this is a
   * belt-and-braces guard).
   */
  useSocketRevalidate(
    key,
    [
      SocketEvents.GAME_UPDATED,
      {
        event: SocketEvents.SECTION_UPDATED,
        when: (payload) => {
          const section = (payload as { section?: string } | undefined)
            ?.section;
          return !section || section === mySection;
        },
      },
    ],
    [key, mySection],
  );

  /*
   * The participant list changes when players seat/leave/are evicted (broadcast
   * as PARTICIPANTS). Revalidate the pair list then (and on reconnect) so this
   * seat's own pair stays current.
   */
  useSocketRevalidate(pairsKey, [SocketEvents.PARTICIPANTS], [pairsKey]);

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
