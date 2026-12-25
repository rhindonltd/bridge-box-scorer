"use client";

import { useMemo } from "react";
import useSWR from "swr";
import type { DirectorTable } from "@/components/tables/DirectorTableControls";
import type { ClientSection } from "@/hooks/use-sections";
import { useSocketSWRSync } from "@/hooks/use-socket-swr-sync";
import { useMovementResolution } from "@/hooks/use-movement-resolution";
import { useSelectedMovementName } from "@/hooks/use-selected-movement-name";
import { fetcher } from "@/lib/client/fetcher";
import type { Pair } from "@/model/participants";
import { SocketEvents } from "@/socket/socket-events";
import { swrKeys } from "@/swr/swr-keys";
import { buildDirectorTable } from "./build-director-table";

/** Unwrap the `{ pairs }` envelope the pairs endpoint returns. */
async function pairsFetcher(url: string): Promise<Pair[]> {
  const response: { pairs: Pair[] } = await fetcher(url);
  return response.pairs;
}

/**
 * The tables of one section as the director's Tables screen shows them: who is
 * seated, which pairs are stationary, where the round-1 boards go, and which
 * empty seats are expected late. Seated pairs stay live over the socket.
 *
 * Also reports how the section's movement fits: `movementName` for the summary
 * line, and `movementMismatch` when a movement is chosen but no longer matches
 * the section's table count (it was resized away from the movement's size).
 */
export function useDirectorTables(
  gameId: string,
  section: ClientSection | undefined,
  expectedLateSeats: Set<string>,
) {
  const { data: pairs } = useSWR<Pair[], Error>(
    swrKeys.pairs(gameId),
    pairsFetcher,
  );

  useSocketSWRSync(
    SocketEvents.PARTICIPANTS,
    (p) => ({
      key: swrKeys.pairs(gameId),
      data: p.participants,
    }),
    [gameId],
  );

  // Stationary pair positions and board placement (round-1 boards, copy,
  // share/relay). Both are empty until a movement is chosen and loaded, and
  // both are suppressed when the section's table count doesn't match the
  // movement's, so a resized section never shows stale guidance.
  const {
    stationary: stationaryPairs,
    placement,
    movementTables,
  } = useMovementResolution(
    section?.selectedMovement ?? null,
    section?.tables ?? 0,
  );

  // `movementTables` is 0 when nothing is resolved (no movement, or a SPEC
  // lookup still loading), so a mismatch is only flagged once it is known. No
  // movement at all is not flagged here: Start Game lists it as outstanding.
  const movementMismatch =
    !!section &&
    section.selectedMovement != null &&
    movementTables > 0 &&
    movementTables !== section.tables;

  // Null when no movement is chosen or a SPEC lookup is still loading.
  const movementName = useSelectedMovementName(
    section?.selectedMovement ?? null,
  );

  const tables = useMemo<DirectorTable[]>(() => {
    if (!section) return [];
    return Array.from({ length: section.tables }, (_, i) =>
      buildDirectorTable(
        section.section,
        i + 1,
        pairs,
        stationaryPairs,
        placement,
        expectedLateSeats,
      ),
    );
  }, [section, pairs, stationaryPairs, placement, expectedLateSeats]);

  return { tables, movementMismatch, movementName };
}
