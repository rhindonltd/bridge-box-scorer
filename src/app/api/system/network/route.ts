import { withBasicRoute } from "@/lib/api/basic-route";
import { success } from "@/lib/api/success";
import { isWifiManagementAvailable } from "@/lib/system/wifi-availability";
import { readSavedSSID } from "@/lib/system/wifi-config";
import { runNmcli } from "@/lib/system/nmcli";
import { splitTerseFields } from "@/lib/system/nmcli-terse";

/**
 * GET /api/system/network
 *
 * Reports the current/saved WiFi connection. On a device without WiFi
 * management (no nmcli, e.g. dev machines / CI) this returns 200 with
 * `available: false` and no live SSID (mirroring the wifi/scan degradation)
 * rather than failing when nmcli is absent. When nmcli is present it reports
 * `available: true` plus the active/saved SSID.
 */
export const GET = withBasicRoute(async () => {
  const savedSSID = readSavedSSID();

  if (!(await isWifiManagementAvailable())) {
    return success({
      wifi: {
        available: false,
        connected: false,
        currentSSID: null,
        savedSSID,
      },
    });
  }

  // One line per access point: `ACTIVE:SSID`. The connected one starts "yes".
  const output = await runNmcli(["-t", "-f", "ACTIVE,SSID", "dev", "wifi"]);
  const active = output
    .split("\n")
    .map(splitTerseFields)
    .find(([isActive]) => isActive === "yes");
  const currentSSID = active?.[1] || null;
  return success({
    wifi: {
      available: true,
      connected: !!currentSSID,
      currentSSID,
      savedSSID,
    },
  });
});
