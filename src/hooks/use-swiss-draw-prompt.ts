"use client";
import { useCallback, useEffect, useState } from "react";
import { useSocketEvent } from "@/hooks/use-socket-event";
import { SocketEvents } from "@/socket/socket-events";
import { requestSwissDrawStatus } from "@/lib/client/swiss";
import {
  lastPromptedRound,
  markRoundPrompted,
} from "@/lib/client/swiss-draw-prompt-seen";
import type {
  SwissDrawStatus,
  SwissDrawStatusPayload,
} from "@/model/swiss-draw-status";

/**
 * The Swiss round this director device should be asked to draw next, if any:
 * a section whose current round has all its results in, with rounds left, that
 * this device has not been asked about yet.
 *
 * Follows the socket-only pattern: the status is requested on mount and on
 * every reconnect (`swiss:requestDrawStatus`), and live `swiss:drawStatus`
 * pushes replace it after each result change or draw. A round reopened by a
 * director correction stops being ready, so the prompt closes until it is
 * complete again. `markHandled` records the round as asked about on this
 * device (Cancel or Draw), so it is not asked again until the next round.
 */
export function useSwissDrawPrompt(gameId: string): {
  prompt: SwissDrawStatus | null;
  markHandled: (round: number) => void;
} {
  const [statuses, setStatuses] = useState<SwissDrawStatus[]>([]);
  const [handled, setHandled] = useState(() => lastPromptedRound(gameId));

  const refresh = useCallback(() => {
    requestSwissDrawStatus(gameId).then(setStatuses, () => {
      // Not connected, or the token was refused: the prompt is a convenience,
      // and the next push or reconnect brings the status.
    });
  }, [gameId]);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useSocketEvent(SocketEvents.CONNECT, refresh, [refresh]);
  useSocketEvent<SwissDrawStatusPayload>(
    SocketEvents.SWISS_DRAW_STATUS,
    (payload) => {
      if (payload.gameId === gameId) setStatuses(payload.statuses);
    },
    [gameId],
  );

  const markHandled = useCallback(
    (round: number) => {
      markRoundPrompted(gameId, round);
      setHandled((current) => Math.max(current, round));
    },
    [gameId],
  );

  const prompt = statuses.find((s) => s.ready && s.round > handled) ?? null;
  return { prompt, markHandled };
}
