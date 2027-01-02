"use client";

import { useMemo } from "react";
import { BoardInstance } from "@/model/participants";
import { useLiveGameData } from "@/hooks/use-live-game-data";
import { participantFetcher, playerSeat } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";

interface RoundResults {
  boards: { boardNumber: number; instances: BoardInstance[] }[];
}

/**
 * Live board instances for the end-of-round team results summary, keyed by
 * board number: `GET .../round-results?boards=…`, asked again whenever the
 * game's results change (see `useLiveGameData`), so a late result from the
 * other room shows up.
 *
 * `null` until the first answer arrives; an empty map when the server could
 * not give one.
 */
export function useRoundResults(
  gameId: string,
  boardNumbers: number[],
): Map<number, BoardInstance[]> | null {
  const { data, error } = useLiveGameData<RoundResults>(
    gameId,
    swrKeys.roundResults(gameId, boardNumbers, playerSeat(gameId)),
    participantFetcher(gameId),
  );
  return useMemo(() => {
    if (data) {
      return new Map(data.boards.map((b) => [b.boardNumber, b.instances]));
    }
    return error ? new Map() : null;
  }, [data, error]);
}
