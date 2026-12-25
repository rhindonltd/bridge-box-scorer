"use client";

import { useMemo } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/client/fetcher";
import type { ResolvedPlayState, Schedule } from "@/modules/play-flow";
import { SocketEvents } from "@/socket/socket-events";
import { swrKeys } from "@/swr/swr-keys";
import {
  isAwaitingAssignment,
  PLAY_STATE_SWR_OPTIONS,
} from "@/swr/play-state-options";
import { useSocketRevalidate } from "./use-socket-revalidate";

/**
 * A seat's play state as the server resolves it: the materialized rounds plus
 * the server's verdict on which round is current, where in the round the seat
 * is, and whether it is between rounds.
 *
 * `schedule` is what the pure play-flow reducer consumes. The play-state route
 * reads the per-game database, which doesn't hold the game-level flags
 * (`handEntryEnabled`, `teamRoundResults` live on the game-index row and come
 * from GameContext), so they are stamped on here; the reducer uses them to
 * gate the optional post-round deal and summary steps.
 *
 * When the director starts the game a `GAME_UPDATED` broadcast revalidates the
 * play state (as does a reconnect), so a waiting player moves into play
 * without a refresh.
 */
export function useResolvedSchedule(
  gameId: string,
  seat: string,
  handEntryEnabled: boolean,
  teamRoundResults: boolean,
) {
  const key = swrKeys.playState(gameId, seat);
  const {
    data: resolved,
    error,
    mutate: refreshResolved,
  } = useSWR<ResolvedPlayState>(key, fetcher, PLAY_STATE_SWR_OPTIONS);

  useSocketRevalidate(key, [SocketEvents.GAME_UPDATED], [key]);

  const schedule = useMemo<Schedule | null>(
    () =>
      resolved && resolved.rounds
        ? {
            assignmentId: resolved.assignmentId,
            side: resolved.side,
            rounds: resolved.rounds,
            handEntryEnabled,
            teamRoundResults,
          }
        : null,
    [resolved, handEntryEnabled, teamRoundResults],
  );

  // Seated but the game hasn't started yet (materialization creates the
  // assignment rows the resolver needs). Distinct from the brief initial load,
  // where there is neither data nor error yet.
  const waitingToStart = !schedule && isAwaitingAssignment(error);

  return { resolved, schedule, waitingToStart, refreshResolved };
}
