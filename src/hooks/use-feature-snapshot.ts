"use client";

import { useEffect, useEffectEvent } from "react";
import { getSocket, emitWithAck, emitEvent } from "@/lib/client/socket";
import { SocketEvents } from "@/socket/socket-events";

/**
 * Shared wiring for the "socket-only, DB-derived" feature contexts
 * (leaderboard, traveller, timer). Each of those follows the same lifecycle:
 *
 *  1. On mount (and on every socket reconnect) request the current snapshot via
 *     an acknowledged `*:requestState` event — which also joins the feature
 *     room server-side — and apply it.
 *  2. Apply pushed `*:sync` events on top for the lifetime of the mount.
 *  3. On unmount (and when the request params change) emit a `*:leave` so the
 *     server stops recomputing for a client that is no longer watching.
 *
 * This hook owns that skeleton so each context only supplies what makes it
 * distinct: how to apply a snapshot/sync payload, the event names, the request
 * and leave payloads, and any extra event listeners (e.g. the timer's
 * `timer:cleared`). `apply` receives a `cancelled` ref so late async responses
 * after unmount are dropped, matching the hand-rolled versions this replaces.
 *
 * `TSnapshot` is the acknowledged request payload's data shape; `TSync` is the
 * pushed sync event's payload shape (usually the same, occasionally wider).
 */
export interface FeatureSnapshotConfig<TSnapshot, TSync> {
  /** Acknowledged request event, e.g. `timer:requestState`. */
  requestEvent: string;
  /** Pushed live-update event, e.g. `timer:sync`. */
  syncEvent: string;
  /** Fire-and-forget leave event, e.g. `timer:leave`. */
  leaveEvent: string;
  /** Payload sent with both the request and the leave (identifies the room). */
  params: Record<string, unknown>;
  /** Apply a snapshot (from the request ack) or a pushed sync payload. */
  apply: (payload: TSnapshot | TSync | null) => void;
  /** Called if the acknowledged request rejects/times out (e.g. clear loading). */
  onRequestError?: () => void;
  /**
   * Extra socket listeners to register for the mount's lifetime, beyond the
   * standard sync + reconnect wiring, as [event, handler] pairs. Each handler
   * always sees the caller's latest props and state.
   */
  extraListeners?: [event: string, handler: (...args: never[]) => void][];
}

export function useFeatureSnapshot<TSnapshot, TSync>(
  config: FeatureSnapshotConfig<TSnapshot, TSync>,
): void {
  const {
    requestEvent,
    syncEvent,
    leaveEvent,
    params,
    apply,
    onRequestError,
    extraListeners,
  } = config;

  // The room is identified by its params: joining a different one (another
  // board, another section) leaves the old room and requests the new one.
  const roomKey = JSON.stringify(params);
  const extraEventsKey = (extraListeners ?? []).map(([e]) => e).join("\n");

  // Read through effect events so they always use the caller's latest
  // callbacks without re-joining the room on every render.
  const onApply = useEffectEvent((payload: TSnapshot | TSync | null) =>
    apply(payload),
  );
  const onError = useEffectEvent(() => onRequestError?.());
  const onExtra = useEffectEvent((index: number, args: unknown[]) => {
    const handler = extraListeners?.[index]?.[1] as
      ((...a: unknown[]) => void) | undefined;
    handler?.(...args);
  });

  useEffect(() => {
    const socket = getSocket();
    const roomParams = JSON.parse(roomKey) as Record<string, unknown>;
    let cancelled = false;

    async function requestSnapshot() {
      try {
        const data = await emitWithAck<TSnapshot | null>(
          requestEvent,
          roomParams,
        );
        if (!cancelled) onApply(data);
      } catch {
        if (!cancelled) onError();
      }
    }

    const handleSync = (payload: TSync) => {
      if (!cancelled) onApply(payload);
    };
    socket.on(syncEvent, handleSync);

    const handleReconnect = () => {
      void requestSnapshot();
    };
    socket.on(SocketEvents.CONNECT, handleReconnect);

    const extras = extraEventsKey
      .split("\n")
      .filter(Boolean)
      .map((event, index): [string, (...args: unknown[]) => void] => [
        event,
        (...args) => onExtra(index, args),
      ]);
    for (const [event, handler] of extras) socket.on(event, handler);

    void requestSnapshot();

    return () => {
      cancelled = true;
      socket.off(syncEvent, handleSync);
      socket.off(SocketEvents.CONNECT, handleReconnect);
      for (const [event, handler] of extras) socket.off(event, handler);
      // Leave the feature room so the server stops recomputing for this client.
      emitEvent(leaveEvent, roomParams);
    };
  }, [requestEvent, syncEvent, leaveEvent, roomKey, extraEventsKey]);
}
