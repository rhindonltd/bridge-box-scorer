/**
 * The shape a game id must have before it is used to find the game's files.
 * Real ids are 32 lowercase hex characters (the game index makes them); the
 * rule is looser so test and seed ids such as `game-1` still work, but it
 * never allows a `.` or `/`, so an id from a request can't reach outside the
 * games folder (e.g. `../system` opening the system database).
 */
const SAFE_GAME_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Whether `gameId` is safe to turn into a file name. */
export function isSafeGameId(gameId: string): boolean {
  return SAFE_GAME_ID.test(gameId);
}
