// The saved-network file lives in a temp directory. The path is read when the
// route's module loads, so set it before anything is imported.
const { wifiFile } = await vi.hoisted(async () => {
  const fsMod = await import("node:fs");
  const osMod = await import("node:os");
  const pathMod = await import("node:path");
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), "bbs-network-"));
  const file = pathMod.join(dir, "wifi.json");
  process.env.WIFI_CONFIG_PATH = file;
  return { wifiFile: file };
});
import fs from "node:fs";
import path from "node:path";
import { apiRequest } from "@/db/test/route-fixture";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
// Running nmcli and probing for it are the outside world.
const { runNmcli, isWifiManagementAvailable } = vi.hoisted(() => ({
  runNmcli: vi.fn(),
  isWifiManagementAvailable: vi.fn(),
}));
vi.mock("@/lib/system/nmcli", () => ({ runNmcli }));
vi.mock("@/lib/system/wifi-availability", () => ({
  isWifiManagementAvailable,
}));

import { GET } from "./route";

/** What `nmcli -t -f ACTIVE,SSID dev wifi` prints: one line per access point. */
function nmcliSays(stdout: string) {
  runNmcli.mockResolvedValue(stdout);
}

async function get() {
  const res = await GET(apiRequest("/api/system/network"));
  return res.json();
}
describe("GET /api/system/network", () => {
  beforeEach(() => {
    runNmcli.mockReset();
    isWifiManagementAvailable.mockResolvedValue(true);
    fs.rmSync(wifiFile, { force: true });
  });
  afterAll(() => {
    fs.rmSync(path.dirname(wifiFile), { recursive: true, force: true });
  });
  it("reports the active SSID and the saved one when WiFi is available", async () => {
    nmcliSays("no:Other\nyes:HomeNet\n");
    fs.writeFileSync(wifiFile, JSON.stringify({ ssid: "SavedNet" }));
    expect(await get()).toEqual({
      success: true,
      result: {
        wifi: {
          available: true,
          connected: true,
          currentSSID: "HomeNet",
          savedSSID: "SavedNet",
        },
      },
    });
  });
  it("keeps a colon inside the active SSID", async () => {
    nmcliSays("yes:Cafe\\:Guest\n");
    const body = await get();
    expect(body.result.wifi.currentSSID).toBe("Cafe:Guest");
  });

  it("reports disconnected when no access point is active", async () => {
    // Regression: the old `| egrep '^yes'` exited 1 here and the route 500ed.
    nmcliSays("no:Other\nno:Another\n");
    const body = await get();
    expect(body.success).toBe(true);
    expect(body.result.wifi.connected).toBe(false);
    expect(body.result.wifi.currentSSID).toBeNull();
  });

  it("reports disconnected with no saved config", async () => {
    nmcliSays("");
    const body = await get();
    expect(body.result.wifi).toEqual({
      available: true,
      connected: false,
      currentSSID: null,
      savedSSID: null,
    });
  });
  it("reports no saved network when the saved file is not valid JSON", async () => {
    nmcliSays("");
    fs.writeFileSync(wifiFile, "{not json");
    const body = await get();
    expect(body.result.wifi.savedSSID).toBeNull();
  });
  it("reports no saved network when the saved file has no ssid", async () => {
    nmcliSays("");
    fs.writeFileSync(wifiFile, JSON.stringify({ password: "x" }));
    const body = await get();
    expect(body.result.wifi.savedSSID).toBeNull();
  });

  it("reports available:false without running nmcli when WiFi management is absent", async () => {
    isWifiManagementAvailable.mockResolvedValue(false);
    fs.writeFileSync(wifiFile, JSON.stringify({ ssid: "SavedNet" }));
    const body = await get();
    expect(body.result.wifi).toEqual({
      available: false,
      connected: false,
      currentSSID: null,
      savedSSID: "SavedNet",
    });
    expect(runNmcli).not.toHaveBeenCalled();
  });
});
