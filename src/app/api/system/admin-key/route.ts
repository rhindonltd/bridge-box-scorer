import { z } from "zod";
import { withAdminRoute } from "@/lib/api/admin-route";
import { success } from "@/lib/api/success";
import { setAdminKey } from "@/db/system/queries/admin-key";
import {
  ADMIN_KEY_LENGTH,
  ADMIN_KEY_WRONG_LENGTH,
} from "@/model/admin-key-policy";

const updateSchema = z.object({
  key: z.string().length(ADMIN_KEY_LENGTH),
});

/**
 * POST /api/system/admin-key
 *
 * Updates the admin key. Requires a valid admin session token (x-admin-token).
 * A key that is not exactly {@link ADMIN_KEY_LENGTH} characters is a 400.
 */
export const POST = withAdminRoute(
  async ({ body }) => {
    await setAdminKey(body.key);
    return success({ message: "Admin key updated." });
  },
  {
    bodySchema: updateSchema,
    invalidBodyMessage: ADMIN_KEY_WRONG_LENGTH,
  },
);
