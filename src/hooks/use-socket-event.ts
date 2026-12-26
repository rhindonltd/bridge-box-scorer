import { useEffect, useEffectEvent } from "react";
import { getSocket } from "@/lib/client/socket";

/**
 * Run `handler` whenever the socket receives `event`, while the component is
 * mounted. The handler always sees the latest props and state, so the listener
 * only re-subscribes when `event` itself changes.
 */
export function useSocketEvent<T>(
  event: string,
  handler: (payload: T) => void,
) {
  const onEvent = useEffectEvent((payload: T) => handler(payload));
  useEffect(() => {
    const socket = getSocket();
    const listener = (payload: T) => onEvent(payload);
    socket.on(event, listener);
    return () => {
      socket.off(event, listener);
    };
  }, [event]);
}
