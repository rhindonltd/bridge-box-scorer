"use client";
import { useCallback } from "react";
import useSWR, { mutate as globalMutate } from "swr";
import { directorFetcher } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";
import { useSocketEvent } from "@/hooks/use-socket-event";
import { SocketEvents } from "@/socket/socket-events";
import type { FinaliseCheckResult } from "@/model/finalise-validator";

/**
 * Fetches whether the game can currently be finalised (every result is in) and
 * keeps it live by revalidating when the game changes, a board result changes,
 * or the socket reconnects, matching the app's socket -> SWR sync pattern.
 * Director-only: the request carries this device's director token.
 */
export function useFinaliseCheck(gameId: string) {
  const key = swrKeys.finaliseCheck(gameId);
  const { data, isLoading, error } = useSWR<FinaliseCheckResult>(
    key,
    directorFetcher(gameId),
  );

  const revalidate = useCallback(() => {
    void globalMutate(key);
  }, [key]);

  useSocketEvent(SocketEvents.GAME_UPDATED, revalidate, [key]);
  useSocketEvent(SocketEvents.BOARD_CONFIRMED, revalidate, [key]);
  useSocketEvent(SocketEvents.BOARD_RESULT_UPDATED, revalidate, [key]);
  useSocketEvent(SocketEvents.CONNECT, revalidate, [key]);

  return {
    canFinalise: data?.canFinalise ?? false,
    problems: data?.problems ?? [],
    isLoading,
    error,
    /**
     * The check has no answer to show because it failed. A failed re-check
     * keeps the last answer (SWR holds it), so this is false then.
     */
    failed: data === undefined && error !== undefined,
    /** Ask the server again (e.g. after the check failed). */
    recheck: revalidate,
  };
}
