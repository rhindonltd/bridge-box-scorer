import { findJoinableGames } from "@/db/game-index/queries";
import { withBasicRoute } from "@/lib/api/basic-route";
import { success } from "@/lib/api/success";

export const GET = withBasicRoute(async () => {
  return success({ games: await findJoinableGames() });
});
