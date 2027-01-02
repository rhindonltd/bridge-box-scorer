import { checkStart } from "@/services/setup/start-game-service";
import { withDirectorRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";

export const GET = withDirectorRoute(async ({ gameId, db }) => {
  return success(await checkStart(gameId, db));
});
