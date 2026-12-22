import { apiRequest, createAdminToken } from "@/db/test/route-fixture";
import { describe, it, expect, vi, beforeEach } from "vitest";
// Probing for nmcli, running it and the sudo helper are the outside world.
// The own-AP lookup and the scan parser are real code.
const { isWifiManagementAvailable, runNmcli, runWifiCtl } = vi.hoisted(() => ({
  isWifiManagementAvailable: vi.fn(),
  runNmcli: vi.fn(),
  runWifiCtl: vi.fn(),
}));
vi.mock("@/lib/system/wifi-availability", () => ({
  isWifiManagementAvailable,
}));
vi.mock("@/lib/system/nmcli", () => ({ runNmcli }));
// Keep the real error classes so the route's `instanceof` check works.
vi.mock("@/lib/system/wifi-ctl", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/system/wifi-ctl")>();
  return { ...actual, runWifiCtl };
});
import { WifiCtlBusyError } from "@/lib/system/wifi-ctl";
import { POST } from "./route";
function post(token?: string) {
  return POST(
    apiRequest("/api/system/wifi/scan", {
      method: "POST",
      headers: token ? { "x-admin-token": token } : {},
    }),
  );
}
/** nmcli as seen on a box whose hotspot "BridgeBox" is up. */
function nmcliWithHotspot(args: string[]): Promise<string> {
  if (args.includes("--active")) {
    return Promise.resolve("BridgeBox-AP:802-11-wireless");
  }
  return Promise.resolve(
    "802-11-wireless.mode:ap\n802-11-wireless.ssid:BridgeBox",
  );
}
describe("POST /api/system/wifi/scan", () => {
  beforeEach(() => {
    runNmcli.mockReset();
    runWifiCtl.mockReset();
    isWifiManagementAvailable.mockResolvedValue(true);
    runNmcli.mockImplementation(nmcliWithHotspot);
  });
  it("scans through the helper and lists the networks without the box's own hotspot", async () => {
    runWifiCtl.mockResolvedValue(
      ["BridgeBox:WPA2:99", "HomeNet:WPA2:80", "Cafe:--:55"].join("\n"),
    );
    const res = await post(await createAdminToken());
    expect(res.status).toBe(200);
    expect(runWifiCtl).toHaveBeenCalledWith("scan");
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.result.available).toBe(true);
    expect(body.result.networks.map((n: { ssid: string }) => n.ssid)).toEqual([
      "HomeNet",
      "Cafe",
    ]);
  });
  it("lists every network when no hotspot is detected", async () => {
    runNmcli.mockRejectedValue(new Error("nmcli missing"));
    runWifiCtl.mockResolvedValue("BridgeBox:WPA2:99\nHomeNet:WPA2:80");
    const res = await post(await createAdminToken());
    const body = await res.json();
    expect(body.result.networks.map((n: { ssid: string }) => n.ssid)).toEqual([
      "BridgeBox",
      "HomeNet",
    ]);
  });
  it("reports a retriable busy result when a provisioning window holds the lock", async () => {
    runWifiCtl.mockRejectedValue(new WifiCtlBusyError());
    const res = await post(await createAdminToken());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: false,
      error: "Another network operation is in progress. Please try again.",
      busy: true,
    });
  });
  it("returns the failure reason when the helper errors", async () => {
    runWifiCtl.mockRejectedValue(new Error("wifi-ctl scan failed"));
    const res = await post(await createAdminToken());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: false,
      error: "wifi-ctl scan failed",
    });
  });
  it("returns the text of a non-Error failure from the helper", async () => {
    runWifiCtl.mockRejectedValue("helper exploded");
    const res = await post(await createAdminToken());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: false,
      error: "helper exploded",
    });
  });
  it("returns 401 without an admin token and never scans", async () => {
    const res = await post();
    expect(res.status).toBe(401);
    expect(runWifiCtl).not.toHaveBeenCalled();
  });
  it("answers success:false without scanning when WiFi management is absent", async () => {
    isWifiManagementAvailable.mockResolvedValue(false);
    const res = await post(await createAdminToken());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: false,
      error: "WiFi management not available on this device",
    });
    expect(runWifiCtl).not.toHaveBeenCalled();
  });
});
