import type { Server } from "socket.io";

// The Socket.IO server is stored on `globalThis`, NOT a module-level variable.
//
// The app runs as two separate bundles that each get their own copy of this
// module: the custom server (`server.ts` → `dist/server.js`, which starts the
// server in `websocket.ts`) and the Next.js route handlers (`.next/server`,
// which call `getIO()` to broadcast after an HTTP mutation). A module-level
// `let` would live once per bundle, so a route handler would never see the
// instance the server created and every HTTP-route broadcast would silently
// no-op. `globalThis` is process-wide and shared across both bundles, so the
// single running process has one shared instance.
//
// This module holds only that slot, and imports nothing from the handlers, so
// the handlers and `socket/broadcast` can reach the server without importing
// `websocket.ts`, which registers them.
const IO_KEY = "__bridgeBoxIO" as const;
type IOGlobal = typeof globalThis & { [IO_KEY]?: Server | null };

/**
 * The running Socket.IO server, or null if it hasn't started yet.
 *
 * Non-socket code (e.g. HTTP API routes that mutate then broadcast) uses this
 * to reach the live server. Returns null rather than throwing so callers can
 * treat "no live server" (e.g. in a unit test) as a no-op broadcast.
 */
export function getIO(): Server | null {
  return (globalThis as IOGlobal)[IO_KEY] ?? null;
}

/** Record (or, with null, forget) the running server. Only `websocket.ts`. */
export function setIO(server: Server | null): void {
  (globalThis as IOGlobal)[IO_KEY] = server;
}
