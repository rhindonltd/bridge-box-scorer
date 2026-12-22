import { withAdminRoute } from "@/lib/api/admin-route";
import { z } from "zod";
import { success } from "@/lib/api/success";
import { isWifiManagementAvailable } from "@/lib/system/wifi-availability";
import { writeWifiConfig } from "@/lib/system/wifi-config";
import { failure } from "@/lib/api/failure";

export const POST = withAdminRoute(async ({ req }) => {
  // No WiFi management on this device: refuse the save with a clear reason.
  if (!(await isWifiManagementAvailable())) {
    return failure("WiFi management not available on this device", 200);
  }

  // Malformed JSON is a client error (400), not a 500: `.catch(() => null)`
  // yields null, which fails the schema below.
  const body = await req.json().catch(() => null);

  const schema = z.object({
    ssid: z.string(),
    password: z.string(),
  });

  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    return failure("Invalid request");
  }

  // Atomic write: a systemd watcher on the box reacts to this file and connects
  // to the new network, so it must never observe a partial write. See
  // `writeWifiConfig`.
  writeWifiConfig(parsed.data);

  return success({ message: "WiFi saved." });
});
