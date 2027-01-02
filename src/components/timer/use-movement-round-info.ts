"use client";

import useSWR from "swr";

import { fetcher } from "@/lib/client/fetcher";
import { storedMovementDetailKey } from "@/swr/swr-keys";
import {
  boardsPerRoundOf,
  expectedRounds,
  type SelectedMovement,
} from "@/model/selected-movement";
import type { MovementByTable } from "@/modules/movement-catalog";

/** The round structure derived from a selected movement. */
export interface MovementRoundInfo {
  /** Total number of rounds the movement plays. */
  rounds: number;
  /** Boards played per round. */
  boardsPerRound: number;
}

type MovementDetailResult = {
  tables: MovementByTable[];
};

/**
 * Derive the round structure ({@link MovementRoundInfo}) of a section's
 * selected movement from the kernel's `expectedRounds` and `boardsPerRoundOf`.
 * A `SPEC` or `TEAMS_SPEC` selection (a pairs or teams library movement) has
 * no round count of its own, so it is fetched from the movement's detail
 * endpoint and read off the first table (every table plays the same number of
 * rounds). Every other source resolves with no fetch.
 *
 * Returns `info: null` when no movement is selected or while a SPEC lookup is
 * still loading/errored, so callers can gate on a concrete result.
 */
export function useMovementRoundInfo(
  selectedMovement: SelectedMovement | null,
): { info: MovementRoundInfo | null; isLoading: boolean } {
  // Only a stored (library) movement is fetched; the others need no call.
  const { data, isLoading } = useSWR<MovementDetailResult>(
    storedMovementDetailKey(selectedMovement),
    fetcher,
  );
  const boardsPerRound = boardsPerRoundOf(selectedMovement);
  const rounds =
    expectedRounds(selectedMovement) ?? data?.tables[0]?.rounds.length;
  if (boardsPerRound == null || rounds == null) {
    return { info: null, isLoading };
  }
  return { info: { rounds, boardsPerRound }, isLoading: false };
}
