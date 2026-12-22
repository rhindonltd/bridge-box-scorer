// The WiFi config file lives in a temp directory. The path is read when the
// route's module loads, so set it before anything is imported.
const { wifiFile } = await vi.hoisted(async () => {
  const fsMod = await import("node:fs");
  const osMod = await import("node:os");
  const pathMod = await import("node:path");
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), "bbs-wifi-"));
  const file = pathMod.join(dir, "wifi.json");
  process.env.WIFI_CONFIG_PATH = file;
  return { wifiFile: file };
});
import fs from "node:fs";
import path from "node:path";
import { apiRequest, createAdminToken } from "@/db/test/route-fixture";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
// Probing for nmcli is the outside world.
const { isWifiManagementAvailable } = vi.hoisted(() => ({
  isWifiManagementAvailable: vi.fn(),
}));
vi.mock("@/lib/system/wifi-availability", () => ({
  isWifiManagementAvailable,
}));
import { POST } from "./route";
function post(body: unknown, token?: string) {
  return POST(
    apiRequest("/api/system/wifi", {
      method: "POST",
      headers: token ? { "x-admin-token": token } : {},
      body,
    }),
  );
}
function savedConfig(): unknown {
  return fs.existsSync(wifiFile)
    ? JSON.parse(fs.readFileSync(wifiFile, "utf-8"))
    : null;
}
describe("POST /api/system/wifi", () => {
  beforeEach(() => {
    isWifiManagementAvailable.mockResolvedValue(true);
    fs.rmSync(wifiFile, { force: true });
  });
  afterAll(() => {
    fs.rmSync(path.dirname(wifiFile), { recursive: true, force: true });
  });
  it("writes the config file for an admin, leaving no temp file behind", async () => {
    const res = await post(
      { ssid: "HomeNet", password: "secret" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      result: { message: "WiFi saved." },
    });
    expect(savedConfig()).toEqual({ ssid: "HomeNet", password: "secret" });
    expect(fs.readdirSync(path.dirname(wifiFile))).toEqual(["wifi.json"]);
  });
  it("returns 400 for an invalid body and writes nothing", async () => {
    const res = await post({ ssid: "HomeNet" }, await createAdminToken());
    expect(res.status).toBe(400);
    expect(savedConfig()).toBeNull();
  });
  it("returns 400, not 500, for a body that is not JSON", async () => {
    const res = await post("{not json", await createAdminToken());
    expect(res.status).toBe(400);
    expect(savedConfig()).toBeNull();
  });
  it("returns 401 without an admin token and writes nothing", async () => {
    const res = await post({ ssid: "x", password: "y" });
    expect(res.status).toBe(401);
    expect(savedConfig()).toBeNull();
  });
  it("answers success:false (200) and writes nothing when WiFi is unavailable", async () => {
    isWifiManagementAvailable.mockResolvedValue(false);
    const res = await post(
      { ssid: "HomeNet", password: "secret" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: false,
      error: "WiFi management not available on this device",
    });
    expect(savedConfig()).toBeNull();
  });
});
