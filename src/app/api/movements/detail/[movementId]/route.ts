import { withBasicRoute } from "@/lib/api/basic-route";
import { success } from "@/lib/api/success";
import { getMovementDetail } from "@/modules/movement-catalog/server";
import { failure } from "@/lib/api/failure";

/**
 * GET /api/movements/detail/[id]
 *
 * Returns full movement details (tables with rounds) for a stored pair
 * movement. The client uses this to display the movement in both "by table"
 * and "by round" views.
 *
 * Rounds store only a board-set index; board numbers for the preview are
 * computed from the spec's default boards-per-round.
 *
 * Response shape:
 * {
 *   name,
 *   tables: [{ tableNumber, rounds: [{ roundNumber, ns/ew, boardStart, boardEnd }] }]
 * }
 */
export const GET = withBasicRoute<{ movementId: string }>(
  async ({ params }) => {
    const movementIdNo = Number(params.movementId);
    if (isNaN(movementIdNo) || movementIdNo < 1) {
      return failure("Invalid movement ID");
    }
    // Unexpected query failures fall through to withBasicRoute's try/catch →
    // 500. The explicit 400/404 branches are part of the endpoint contract and
    // return directly.
    const detail = await getMovementDetail(movementIdNo);
    if (!detail) {
      return failure("Movement not found", 404);
    }
    return success(detail);
  },
);
