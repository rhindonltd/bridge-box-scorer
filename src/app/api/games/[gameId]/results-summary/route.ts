import { getResultsSummary } from "@/db/games/queries/get-results-summary";
import { withDirectorRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";

export const GET = withDirectorRoute(async ({ db }) => {
  return success(await getResultsSummary(db));
});
