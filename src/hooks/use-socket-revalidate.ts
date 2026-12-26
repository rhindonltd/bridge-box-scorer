"use client";

import { useEffect, useEffectEvent } from "react";
import { mutate as globalMutate } from "swr";
import { getSocket } from "@/lib/client/socket";
import { SocketEvents } from "@/socket/socket-events";

/**
 * One trigger for {@link useSocketRevalidate}: a socket event that should cause
 * the given SWR key to revalidate. An optional `when` predicate gates the
 * revalidation on the event payload (e.g. only when a section-scoped update
 * names this consumer's section).
 */
export interface RevalidateTrigger {
  event: string;
  when?: (payload: unknown) => boolean;
}

/**
 * Revalidate an SWR key in response to socket events: the "mutate to
 * revalidate" companion to `useSocketSWRSync`, for screens that refetch
 * rather than merge the pushed payload.
 *
 * A reconnect (`CONNECT`) always revalidates, since a device may have missed
 * updates while offline, so callers list only their domain events.
 *
 * `triggers` may be event-name strings (revalidate unconditionally) or
 * {@link RevalidateTrigger} objects (revalidate only when `when` returns true).
 * The latest `key` and `when` predicates are always used, so the listeners
 * only re-subscribe when the list of event names changes.
 */
export function useSocketRevalidate(
  key: string,
  triggers: (string | RevalidateTrigger)[],
): void {
  const eventsKey = triggers
    .map((t) => (typeof t === "string" ? t : t.event))
    .join("\n");

  const revalidate = useEffectEvent(() => {
    void globalMutate(key);
  });
  const onTrigger = useEffectEvent((index: number, payload: unknown) => {
    const trigger = triggers[index];
    const when = typeof trigger === "string" ? undefined : trigger.when;
    if (!when || when(payload)) revalidate();
  });

  useEffect(() => {
    const socket = getSocket();
    const handlers = eventsKey
      .split("\n")
      .filter(Boolean)
      .map((event, index): [string, (payload: unknown) => void] => [
        event,
        (payload) => onTrigger(index, payload),
      ]);
    const onReconnect = () => revalidate();
    for (const [event, handler] of handlers) socket.on(event, handler);
    socket.on(SocketEvents.CONNECT, onReconnect);
    return () => {
      for (const [event, handler] of handlers) socket.off(event, handler);
      socket.off(SocketEvents.CONNECT, onReconnect);
    };
  }, [eventsKey]);
}
