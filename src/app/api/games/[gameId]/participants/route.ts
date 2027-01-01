import { findPairs } from "@/db/game/queries/find-pairs";
import { withGameRoute } from "@/lib/api/game-route";
import { success } from "@/lib/api/success";

export const GET = withGameRoute(async ({ db }) => {
  return success({ pairs: await findPairs(db) });
});
