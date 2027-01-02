"use client";
import useSWR from "swr";
import type { BridgeGame } from "@/db/game-index/schema";
import { unwrapFetcher } from "@/lib/client/fetcher";
import { useSocketEvent } from "@/hooks/use-socket-event";
import { SocketEvents } from "@/socket/socket-events";
const readGames = unwrapFetcher<BridgeGame[]>("games");
/**
 * A lobby list of games (the joinable games, or the finalised ones), read over
 * HTTP from `key` and kept current. It asks again when the server announces
 * that the list of games changed (`games:changed`, sent to every device after a
 * game is created, deleted, finalised or reopened, or its date changes), and on
 * every reconnect, since a device that was offline missed those
 * announcements.
 */
export function useLobbyGames(key: string) {
  const { data, isLoading, mutate } = useSWR<BridgeGame[], Error>(
    key,
    readGames,
  );
  const askAgain = () => {
    void mutate();
  };
  useSocketEvent(SocketEvents.GAMES_CHANGED, askAgain);
  useSocketEvent(SocketEvents.CONNECT, askAgain);
  return { games: data ?? [], isLoading };
}
