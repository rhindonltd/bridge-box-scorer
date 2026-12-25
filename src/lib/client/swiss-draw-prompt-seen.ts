/**
 * The last Swiss round this device has already been asked about, per game, so
 * the "draw the next round?" prompt is shown once per round: a director who
 * cancels it (or goes to draw) is not asked again until the next round's
 * results are all in, even after a reload. Kept in localStorage.
 */
const key = (gameId: string) => `swiss-draw-prompt:${gameId}`;

/** The highest round already prompted for on this device, or 0. */
export function lastPromptedRound(gameId: string): number {
  if (typeof localStorage === "undefined") return 0;
  const value = Number(localStorage.getItem(key(gameId)));
  return Number.isInteger(value) && value > 0 ? value : 0;
}

/** Remember that this device has been asked about `round`. */
export function markRoundPrompted(gameId: string, round: number): void {
  if (typeof localStorage === "undefined") return;
  if (round > lastPromptedRound(gameId)) {
    localStorage.setItem(key(gameId), String(round));
  }
}
