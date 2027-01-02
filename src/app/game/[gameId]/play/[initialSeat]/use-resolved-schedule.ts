"use client";
import { useMemo } from "react";
import { fetcher } from "@/lib/client/fetcher";
import type { ResolvedPlayState, Schedule } from "@/modules/play-flow";
import { parseSeat } from "@/model/participants";
import { swrKeys } from "@/swr/swr-keys";
import {
  isAwaitingAssignment,
  PLAY_STATE_SWR_OPTIONS,
} from "@/swr/play-state-options";
import { useLiveGameData } from "../../../../../hooks/use-live-game-data";
/**
 * What a seat's play state depends on: the game's setup (the start, a Swiss
 * round drawn, the movement), the seating (names, late pairs), the table's
 * entries (a clash) and the results (a board confirmed or ruled). A schedule
 * change (`schedule`) is not listed: `usePlayStateSync` answers it itself,
 * because it replaces the seat's position rather than following it.
 */
const TOPICS = ["game", "participants", "entries", "results"] as const;
/**
 * The section of a seat, or null for a malformed seat (which then follows
 * only the notifications that name no section: it can have no results).
 */
function seatSection(seat: string): string | null {
  try {
    return parseSeat(seat).section;
  } catch {
    return null;
  }
}
/**
 * A seat's play state as the server resolves it: the materialized rounds plus
 * the server's verdict on which round is current, where in the round the seat
 * is, and whether it is between rounds.
 *
 * Read over HTTP and read again after every `game:changed` it depends on (see
 * {@link TOPICS}) and on reconnect. Results and entries are announced for the
 * sections they touch, so a seat reads again only for its own section's
 * tables.
 *
 * `schedule` is what the pure play-flow reducer consumes. The play-state route
 * reads the per-game database, which doesn't hold the game-level flags
 * (`handEntryEnabled`, `teamRoundResults` live on the game-index row and come
 * from GameContext), so they are stamped on here; the reducer uses them to
 * gate the optional post-round deal and summary steps.
 */
export function useResolvedSchedule(
  gameId: string,
  seat: string,
  handEntryEnabled: boolean,
  teamRoundResults: boolean,
) {
  const section = seatSection(seat);
  const {
    data: resolved,
    error,
    mutate: refreshResolved,
  } = useLiveGameData<ResolvedPlayState>(
    gameId,
    swrKeys.playState(gameId, seat),
    fetcher,
    { topics: TOPICS, section, config: PLAY_STATE_SWR_OPTIONS },
  );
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
  return { resolved, schedule, section, waitingToStart, refreshResolved };
}
