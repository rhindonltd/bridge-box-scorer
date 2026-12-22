import { z } from "zod";
import { listPairMovements } from "@/modules/movement-catalog/server";
import { withBasicRoute } from "@/lib/api/basic-route";
import { success } from "@/lib/api/success";
import { failure } from "@/lib/api/failure";

const tablesSchema = z.coerce.number().int().min(1);

export const GET = withBasicRoute<{ tables: string }>(async ({ params }) => {
  const parsed = tablesSchema.safeParse(params.tables);

  if (!parsed.success) {
    return failure("Invalid table count");
  }

  // Query failures fall through to withBasicRoute's try/catch → 500.
  return success(await listPairMovements(parsed.data));
});
