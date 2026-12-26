import { setDirectorToken } from "@/lib/client/director-token";
import { heldSeats } from "@/lib/client/player-token";
import { newOwnSignInId } from "@/lib/client/director-alerts-seen";
import { apiRequest } from "@/lib/client/api-request";

/**
 * Becoming a game's director on this device: claiming a share code (or the
 * admin key), and generating a share code for a co-director.
 */
/**
 * Become a director of `forGameId` by claiming a share code, or with the
 * Bridge Box's admin key. No auth (the caller has no token yet): the code is the
 * credential. On success the minted director token is stored locally keyed by
 * the resolved gameId, which is returned. Throws with the server's error
 * message (e.g. invalid/expired/used code) on failure.
 */
export async function claimDirectorCode(
  code: string,
  forGameId: string,
): Promise<string> {
  const { directorToken, gameId } = await apiRequest<{
    directorToken: string;
    gameId: string;
  }>("/api/director-codes/claim", {
    method: "POST",
    // The gameId lets the server accept the admin key for this game; the
    // held seats let the other directors' alert say who this device is, and
    // the origin id lets this device skip that alert itself.
    body: {
      code,
      gameId: forGameId,
      seats: heldSeats(),
      originId: newOwnSignInId(),
    },
    errorMessage: "Failed to claim code",
  });
  setDirectorToken(gameId, directorToken);

  return gameId;
}

/**
 * Mint a short, single-use director share code for a game (director-only).
 * Returns the code; throws with the server's error message on failure.
 */
export async function generateShareCode(gameId: string): Promise<string> {
  const { code } = await apiRequest<{ code: string }>(
    `/api/games/${gameId}/share-code`,
    {
      method: "POST",
      asDirectorOf: gameId,
      errorMessage: "Failed to generate code",
    },
  );
  return code;
}
