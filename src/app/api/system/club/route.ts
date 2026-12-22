import { findClub } from "@/db/system/queries/find-club";
import { upsertClub } from "@/db/system/actions/upsert-club";
import { z } from "zod";
import { withBasicRoute } from "@/lib/api/basic-route";
import { withAdminRoute } from "@/lib/api/admin-route";
import { success } from "@/lib/api/success";

const clubSchema = z.object({
  name: z.string(),
  clubNumber: z.string(),
});

// Reading club info is public (it feeds the USEBIO export and displays), but
// writing it is a device setting and requires the admin token — consistent
// with the other device settings (wifi, admin-key).
export const GET = withBasicRoute(async () => {
  return success({ club: await findClub() });
});

export const POST = withAdminRoute(
  async ({ body }) => {
    await upsertClub(body.name, body.clubNumber);
    return success({});
  },
  { bodySchema: clubSchema },
);
