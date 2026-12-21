import { checkStart } from "@/services/start-game-service";
import { withDirectorRoute } from "@/lib/api/directorRoute";
import { success } from "@/lib/api/success";

export const GET = withDirectorRoute(async ({ gameId, db }) => {
  return success(await checkStart(gameId, db));
});
