"use client";
import { useCallback, useState } from "react";
import { directorFetcher, unwrapFetcher } from "@/lib/client/fetcher";
import { useLiveGameData } from "@/hooks/use-live-game-data";
import { swrKeys } from "@/swr/swr-keys";
import {
  lastPromptedRound,
  markRoundPrompted,
} from "@/lib/client/swiss-draw-prompt-seen";
import type { SwissDrawStatus } from "@/model/swiss-draw-status";
const TOPICS = ["game", "results"] as const;
/**
 * The Swiss round this director device should be asked to draw next, if any:
 * a section whose current round has all its results in, with rounds left, that
 * this device has not been asked about yet.
 *
 * The draw status is read over HTTP (`GET .../swiss-draw-status`), and read
 * again whenever the game's results or setup change (`game:changed`, topics
 * `results` and `game`: a result in, a correction, a round drawn) and on
 * reconnect. A round reopened by a director correction stops being ready, so
 * the prompt closes until it is complete again. A failed read shows no prompt:
 * the prompt is a convenience, and the next notification or reconnect asks
 * again. `markHandled` records the round as asked about on this device (Cancel
 * or Draw), so it is not asked again until the next round.
 */
export function useSwissDrawPrompt(gameId: string): {
  prompt: SwissDrawStatus | null;
  markHandled: (round: number) => void;
} {
  const { data: statuses } = useLiveGameData<SwissDrawStatus[]>(
    gameId,
    swrKeys.swissDrawStatus(gameId),
    unwrapFetcher<SwissDrawStatus[]>("statuses", directorFetcher(gameId)),
    { topics: TOPICS },
  );
  const [handled, setHandled] = useState(() => lastPromptedRound(gameId));
  const markHandled = useCallback(
    (round: number) => {
      markRoundPrompted(gameId, round);
      setHandled((current) => Math.max(current, round));
    },
    [gameId],
  );
  const prompt =
    (statuses ?? []).find((s) => s.ready && s.round > handled) ?? null;
  return { prompt, markHandled };
}
