"use client";

import { fetcher } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";
import { useLiveGameData } from "@/hooks/use-live-game-data";
import { SelectedMovement } from "@/model/selected-movement";

/**
 * A section as seen by the client: its config plus the parsed per-section
 * movement selection (null until chosen).
 */
export interface ClientSection {
  section: string;
  label: string;
  tables: number;
  ordinal: number;
  selectedMovement: SelectedMovement | null;
}

const TOPICS = ["game"] as const;
/**
 * Fetch the game's sections and keep them live: read again when the game's
 * setup changes (`game:changed`, topic `game`: a section added, renamed,
 * resized, split or deleted, or its movement chosen) and on reconnect.
 */
export function useSections(gameId: string) {
  const { data, isLoading, error } = useLiveGameData<{
    sections: ClientSection[];
  }>(gameId, swrKeys.sections(gameId), fetcher, { topics: TOPICS });

  return {
    sections: data?.sections ?? [],
    isLoading,
    error,
  };
}
