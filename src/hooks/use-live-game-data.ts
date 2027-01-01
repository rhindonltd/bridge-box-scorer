"use client";

import { useEffect, useEffectEvent } from "react";
import useSWR, { type SWRConfiguration, type SWRResponse } from "swr";
import { emitWithAck, getSocket } from "@/lib/client/socket";
import {
  SocketEvents,
  type ChangeTopic,
  type GameChanged,
} from "@/socket/socket-events";

/**
 * How long a screen waits after the first `game:changed` before it asks again.
 * Notifications that arrive in the meantime (a table's results land together,
 * a bulk import) are answered by the same request. The window starts at the
 * first notification and is not extended by later ones, so a screen is never
 * more than this behind, plus the request itself.
 */
export const COALESCE_MS = 100;
const DEFAULT_TOPICS: readonly ChangeTopic[] = ["results"];
/**
 * Whether a `game:changed` notification concerns a screen: it is for the
 * screen's game, names one of its topics, and either names no sections, or the
 * screen shows the whole game (`section` undefined), or it names the screen's
 * section.
 */
export function concerns(
  payload: GameChanged | undefined,
  gameId: string,
  topics: readonly ChangeTopic[],
  section?: string | null,
): boolean {
  if (payload?.gameId !== gameId) return false;
  if (!payload.topics?.some((t) => topics.includes(t))) return false;
  if (section === undefined || !payload.sections) return true;
  return section !== null && payload.sections.includes(section);
}

/**
 * Server-owned game state, read over HTTP and kept current.
 *
 * It is SWR for `key` with `fetcher`, plus one rule for staying in step: ask
 * the server again whenever it announces that one of `topics` changed for
 * this game (`game:changed`, sent to the game's room after each committed
 * change). The answer is always what HTTP returns; the notification carries no
 * state.
 *
 * - `topics` defaults to `["results"]`.
 * - `section` is for data about one section (a seat's play state): a
 *   notification that names its sections is then ignored unless it names this
 *   one. Without `section` the screen shows the whole game and asks again
 *   whatever sections a notification names.
 *
 * - Several notifications close together cost one request (see
 *   {@link COALESCE_MS}). One arriving while a request is in flight starts
 *   another, and SWR discards the older answer, so the screen ends on the
 *   newest state.
 * - On mount and on every reconnect it (re)joins the game's room, waits for the
 *   server to confirm, then asks again. Notifications missed while
 *   disconnected are not replayed, so this is what brings the screen back in
 *   step; joining before asking means a change made while the request is
 *   running still arrives as a notification.
 * - SWR also asks again when the window regains focus.
 * - Pass `key` null to fetch nothing (and listen for nothing).
 * - `config` is passed to SWR (e.g. not to retry a refusal).
 *
 * Listeners and the pending timer are removed on unmount and whenever the
 * game, key, topics or section changes.
 */
export function useLiveGameData<T>(
  gameId: string,
  key: string | null,
  fetcher: (url: string) => Promise<T>,
  {
    topics = DEFAULT_TOPICS,
    section,
    config,
  }: {
    topics?: readonly ChangeTopic[];
    section?: string | null;
    config?: SWRConfiguration<T>;
  } = {},
): SWRResponse<T> {
  const swr = useSWR<T>(key, fetcher, config);
  // The listener re-subscribes only when the topics themselves change, not
  // when a caller passes a new array with the same topics.
  const topicsKey = topics.join(",");
  const revalidate = useEffectEvent(() => {
    void swr.mutate();
  });

  useEffect(() => {
    if (key === null) return;
    const socket = getSocket();
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const askSoon = () => {
      if (timer !== null) return;
      // Cleared on cleanup, so it never fires for an unmounted screen.
      timer = setTimeout(() => {
        timer = null;
        revalidate();
      }, COALESCE_MS);
    };
    const wanted = topicsKey.split(",") as ChangeTopic[];
    const onChanged = (payload: GameChanged) => {
      if (concerns(payload, gameId, wanted, section)) askSoon();
    };
    const rejoinThenAsk = () => {
      emitWithAck(SocketEvents.JOIN_GAME, { gameId })
        .catch(() => undefined)
        .finally(() => {
          if (active) revalidate();
        });
    };

    socket.on(SocketEvents.GAME_CHANGED, onChanged);
    socket.on(SocketEvents.CONNECT, rejoinThenAsk);
    if (socket.connected) rejoinThenAsk();

    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
      socket.off(SocketEvents.GAME_CHANGED, onChanged);
      socket.off(SocketEvents.CONNECT, rejoinThenAsk);
    };
  }, [gameId, key, topicsKey, section]);

  return swr;
}
