import { withBasicRoute } from "@/lib/api/basic-route";
import { success } from "@/lib/api/success";
import { getTeamMovementDetail } from "@/modules/movement-catalog/server";
import { failure } from "@/lib/api/failure";

/**
 * GET /api/movements/teams/detail/[id]
 *
 * One stored teams movement laid out by table (home team NS, visiting team EW,
 * board numbers per round), for the movement preview. 404 when no supported
 * teams movement has that id.
 */
export const GET = withBasicRoute<{ movementId: string }>(
  async ({ params }) => {
    const movementIdNo = Number(params.movementId);
    if (!Number.isInteger(movementIdNo) || movementIdNo < 1) {
      return failure("Invalid movement ID");
    }
    const detail = await getTeamMovementDetail(movementIdNo);
    if (!detail) {
      return failure("Movement not found", 404);
    }
    return success(detail);
  },
);
