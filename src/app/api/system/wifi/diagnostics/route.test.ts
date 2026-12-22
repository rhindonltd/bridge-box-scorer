import { apiRequest, createAdminToken } from "@/db/test/route-fixture";
import { describe, it, expect, vi, beforeEach } from "vitest";
// Probing for nmcli and running it are the outside world. The own-AP lookup
// is real code on top of nmcli.
const { isWifiManagementAvailable, runNmcli } = vi.hoisted(() => ({
  isWifiManagementAvailable: vi.fn(),
  runNmcli: vi.fn(),
}));
vi.mock("@/lib/system/wifi-availability", () => ({
  isWifiManagementAvailable,
}));
vi.mock("@/lib/system/nmcli", () => ({ runNmcli }));
import { GET } from "./route";
function get(token?: string) {
  return GET(
    apiRequest("/api/system/wifi/diagnostics", {
      headers: token ? { "x-admin-token": token } : {},
    }),
  );
}
/** nmcli as seen on a box whose hotspot "BridgeBox-AP" is up. */
function nmcliWithHotspot(args: string[]): Promise<string> {
  if (args.includes("permissions")) {
    return Promise.resolve(
      [
        "org.freedesktop.NetworkManager.network-control:yes",
        "org.freedesktop.NetworkManager.enable-disable-wifi:auth",
      ].join("\n"),
    );
  }
  if (args.includes("--active")) {
    return Promise.resolve(
      "BridgeBox-AP:802-11-wireless\nWired:802-3-ethernet",
    );
  }
  return Promise.resolve(
    "802-11-wireless.mode:ap\n802-11-wireless.ssid:BridgeBox",
  );
}
describe("GET /api/system/wifi/diagnostics", () => {
  beforeEach(() => {
    runNmcli.mockReset();
    isWifiManagementAvailable.mockResolvedValue(true);
  });
  it("returns parsed permissions, active connections and the detected hotspot", async () => {
    runNmcli.mockImplementation(nmcliWithHotspot);
    const res = await get(await createAdminToken());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      result: {
        wifiManagementAvailable: true,
        permissions: [
          {
            key: "org.freedesktop.NetworkManager.network-control",
            value: "yes",
          },
          {
            key: "org.freedesktop.NetworkManager.enable-disable-wifi",
            value: "auth",
          },
        ],
        activeConnections: "BridgeBox-AP:802-11-wireless\nWired:802-3-ethernet",
        ownAp: { connectionName: "BridgeBox-AP", ssid: "BridgeBox" },
      },
    });
  });
  it("captures an nmcli failure instead of throwing", async () => {
    runNmcli.mockRejectedValue(new Error("nmcli boom"));
    const res = await get(await createAdminToken());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.result.permissions).toBeNull();
    expect(body.result.permissionsError).toContain("nmcli boom");
    expect(body.result.activeConnections).toBeNull();
    expect(body.result.activeConnectionsError).toContain("nmcli boom");
    expect(body.result.ownAp).toBeNull();
  });
  it("keeps a permission line without a colon as a key with an empty value", async () => {
    runNmcli.mockImplementation((args: string[]) =>
      args.includes("permissions")
        ? Promise.resolve("malformed-line")
        : nmcliWithHotspot(args),
    );
    const res = await get(await createAdminToken());
    const body = await res.json();
    expect(body.result.permissions).toEqual([
      { key: "malformed-line", value: "" },
    ]);
  });
  it("reports the text of a non-Error nmcli failure", async () => {
    runNmcli.mockRejectedValue("nmcli exploded");
    const res = await get(await createAdminToken());
    const body = await res.json();
    expect(body.result.permissionsError).toBe("nmcli exploded");
    expect(body.result.activeConnectionsError).toBe("nmcli exploded");
  });
  it("reports wifiManagementAvailable:false without running nmcli when it is absent", async () => {
    isWifiManagementAvailable.mockResolvedValue(false);
    const res = await get(await createAdminToken());
    expect(await res.json()).toEqual({
      success: true,
      result: {
        wifiManagementAvailable: false,
        permissions: null,
        ownAp: null,
        activeConnections: null,
      },
    });
    expect(runNmcli).not.toHaveBeenCalled();
  });
  it("returns 401 without an admin token and runs nothing", async () => {
    const res = await get();
    expect(res.status).toBe(401);
    expect(runNmcli).not.toHaveBeenCalled();
  });
});
