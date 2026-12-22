import { z } from "zod";
import { withAdminRoute } from "@/lib/api/admin-route";
import { success } from "@/lib/api/success";
import { setAdminKey } from "@/db/system/queries/admin-key";

const updateSchema = z.object({
  key: z.string().min(4),
});

/**
 * POST /api/system/admin-key
 *
 * Updates the admin key. Requires a valid admin session token (x-admin-token).
 */
export const POST = withAdminRoute(
  async ({ body }) => {
    await setAdminKey(body.key);
    return success({ message: "Admin key updated." });
  },
  {
    bodySchema: updateSchema,
    invalidBodyMessage: "Admin key must be at least 4 characters",
  },
);
