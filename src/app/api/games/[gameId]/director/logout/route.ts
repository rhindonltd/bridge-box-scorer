import { withDirectorRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";
import { deleteLoginSession } from "@/db/system/actions/delete-login-session";

/**
 * POST /api/games/[gameId]/director/logout
 *
 * Signs this device out of directing the game by deleting its director session,
 * so the token stops working even if it was copied. Other directors' sessions
 * are untouched. The client clears its stored token separately.
 *
 * Allowed on a finalised game too: signing out changes nothing in the game.
 */
export const POST = withDirectorRoute(async ({ req }) => {
  // withDirectorRoute has already checked this header holds this game's session.
  await deleteLoginSession(req.headers.get("x-director-token")!);
  return success({ signedOut: true });
});
