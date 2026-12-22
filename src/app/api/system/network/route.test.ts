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
const { exec, isWifiManagementAvailable } = vi.hoisted(() => ({
  exec: vi.fn(),
  isWifiManagementAvailable: vi.fn(),
}));
vi.mock("child_process", async (importActual) => {
  const actual = await importActual<typeof import("child_process")>();
  return { ...actual, exec, default: { ...actual, exec } };
});
vi.mock("@/lib/system/wifi-availability", () => ({
  isWifiManagementAvailable,
}));
import { GET } from "./route";
function nmcliSays(stdout: string) {
  exec.mockImplementation(((_cmd: string, cb: unknown) => {
    (cb as (e: unknown, r: { stdout: string; stderr: string }) => void)(null, {
      stdout,
      stderr: "",
    });
  }) as never);
}
async function get() {
  const res = await GET(apiRequest("/api/system/network"));
  return res.json();
}
describe("GET /api/system/network", () => {
  beforeEach(() => {
    exec.mockReset();
    isWifiManagementAvailable.mockResolvedValue(true);
    fs.rmSync(wifiFile, { force: true });
  });
  afterAll(() => {
    fs.rmSync(path.dirname(wifiFile), { recursive: true, force: true });
  });
  it("reports the active SSID and the saved one when WiFi is available", async () => {
    // nmcli's egrep output for the active line, without a trailing newline
    // (the route does not trim, so a trailing "\n" would leak into the SSID).
    nmcliSays("yes:HomeNet");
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
    expect(exec).not.toHaveBeenCalled();
  });
});
