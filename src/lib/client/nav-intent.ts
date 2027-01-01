/**
 * Where a screen is about to navigate after an action that also changes the
 * game's state (finalise, reopen).
 *
 * The server notifies the change (`game:changed`) as it commits, so a state
 * guard on the current page can read the changed game and redirect somewhere
 * else before the screen's own navigation runs. Recording the intended
 * destination before the request lets the guards send the user there instead.
 * Client-only, and cleared once used.
 */
let intent: string | null = null;

/** Record where this screen will go once its current action succeeds. */
export function setNavIntent(path: string): void {
  intent = path;
}

/** Forget a recorded destination (e.g. the action failed). */
export function clearNavIntent(): void {
  intent = null;
}

/** Take the recorded destination, if any, clearing it. */
export function takeNavIntent(): string | null {
  const path = intent;
  intent = null;
  return path;
}
