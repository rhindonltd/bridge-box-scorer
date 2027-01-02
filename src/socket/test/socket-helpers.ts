import type { Socket } from "socket.io-client";

export function emitWithAck<T = any>(
  socket: Socket,
  event: string,
  payload: any,
): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (response: T) => {
      resolve(response);
    });
  });
}

/** Resolve with the next `event` payload; reject (and stop listening) on timeout. */
export function waitForEvent(socket: any, event: string, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const onEvent = (data: any) => {
      clearTimeout(timer);
      resolve(data);
    };
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timeout waiting for event: ${event}`));
    }, timeout);

    socket.once(event, onEvent);
  });
}

/** Wait `ms` milliseconds (to let a server finish work a test cannot await). */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Record every `events` message `socket` receives from now on, so a test can
 * count what a client was (and was not) sent.
 */
export function recordEvents(socket: Socket, events: string[]) {
  const seen: { event: string; payload: any }[] = [];
  for (const event of events) {
    socket.on(event, (payload: any) => seen.push({ event, payload }));
  }
  return {
    seen,
    count: (event: string) => seen.filter((s) => s.event === event).length,
  };
}
