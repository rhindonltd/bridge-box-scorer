import { readExpectedLateSeats } from "@/db/games/queries/expected-late-seats";
import { withDirectorRoute } from "@/lib/api/director-route";
import { success } from "@/lib/api/success";

export const GET = withDirectorRoute(async ({ db }) => {
  const seats = await readExpectedLateSeats(db);
  return success({ seats: [...seats] });
});
