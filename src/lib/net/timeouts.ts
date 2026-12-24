/**
 * How long the box waits on the outside world before giving up. Without a
 * limit, a call to a service that stops answering (or a WiFi command that
 * hangs) holds the request open until the operating system gives up, which
 * can take minutes, while the director's screen shows only a spinner.
 */

/** A call to the EBU or BridgeWebs (an upload, a parse, an events list). */
export const SERVICE_TIMEOUT_MS = 30_000;

/** Downloading the EBU's full player list, a large file. */
export const PLAYER_LIST_TIMEOUT_MS = 120_000;

/** A system command: `nmcli`, or the WiFi helper (joining a network). */
export const SYSTEM_COMMAND_TIMEOUT_MS = 60_000;
