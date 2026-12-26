import { useEffect, useEffectEvent } from "react";
import { mutate } from "swr";
import { getSocket } from "@/lib/client/socket";
import { SocketEventMap } from "@/socket/socket-event-map";

/**
 * Merge a socket event into the SWR cache: when `event` arrives, `handler`
 * says which key to update and with what (or null to ignore the event), and
 * the cache is updated without refetching. The handler always sees the latest
 * props and state, so the listener only re-subscribes when `event` changes.
 */
export function useSocketSWRSync<E extends keyof SocketEventMap>(
  event: E,
  handler: (
    payload: SocketEventMap[E],
  ) => { key: string; data: unknown } | null,
) {
  const onEvent = useEffectEvent((payload: SocketEventMap[E]) => {
    const result = handler(payload);
    if (!result) return;
    mutate(result.key, result.data, false);
  });
  useEffect(() => {
    const socket = getSocket();
    const listener = (payload: SocketEventMap[E]) => onEvent(payload);
    socket.on(event as string, listener);
    return () => {
      socket.off(event as string, listener);
    };
  }, [event]);
}
