import { apiRequest, createAdminToken } from "@/db/test/route-fixture";
import { describe, it, expect, vi, beforeEach } from "vitest";
// Probing for nmcli and the sudo helper are the outside world.
const { isWifiManagementAvailable, runWifiCtl } = vi.hoisted(() => ({
  isWifiManagementAvailable: vi.fn(),
  runWifiCtl: vi.fn(),
}));
vi.mock("@/lib/system/wifi-availability", () => ({
  isWifiManagementAvailable,
}));
// Keep the real error classes so the route's `instanceof` check works.
vi.mock("@/lib/system/wifi-ctl", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/system/wifi-ctl")>();
  return { ...actual, runWifiCtl };
});
import { WifiCtlBusyError } from "@/lib/system/wifi-ctl";
import { POST } from "./route";
function post(body: unknown, token?: string) {
  return POST(
    apiRequest("/api/system/wifi/test", {
      method: "POST",
      headers: token ? { "x-admin-token": token } : {},
      body,
    }),
  );
}
describe("POST /api/system/wifi/test", () => {
  beforeEach(() => {
    runWifiCtl.mockReset();
    isWifiManagementAvailable.mockResolvedValue(true);
  });
  it("passes the ssid and password to test-connect and reports success on ok", async () => {
    runWifiCtl.mockResolvedValue("TEST_RESULT: ok (connected + internet)\n");
    const res = await post(
      { ssid: "HomeNet", password: "secret" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      result: { connected: true, internet: true },
    });
    expect(runWifiCtl).toHaveBeenCalledWith("test-connect", [
      "HomeNet",
      "secret",
    ]);
  });
  it("passes the hidden flag through as the third argument", async () => {
    runWifiCtl.mockResolvedValue("TEST_RESULT: ok (x)");
    await post(
      { ssid: "Hidden", password: "pw", hidden: true },
      await createAdminToken(),
    );
    expect(runWifiCtl).toHaveBeenCalledWith("test-connect", [
      "Hidden",
      "pw",
      "yes",
    ]);
  });
  it("treats connected-no-internet as connected, with internet:false", async () => {
    runWifiCtl.mockResolvedValue(
      "TEST_RESULT: connected-no-internet (associated but no route out)",
    );
    const res = await post(
      { ssid: "HomeNet", password: "secret" },
      await createAdminToken(),
    );
    expect(await res.json()).toEqual({
      success: true,
      result: { connected: true, internet: false },
    });
  });
  it("reports failure when the helper says failed", async () => {
    runWifiCtl.mockResolvedValue(
      "TEST_RESULT: failed (could not connect — check password/SSID)",
    );
    const res = await post(
      { ssid: "HomeNet", password: "wrong" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: false,
      error: "Failed to connect to the network",
    });
  });
  it("reports failure when the helper prints no result line", async () => {
    runWifiCtl.mockResolvedValue("something unexpected\n");
    const res = await post(
      { ssid: "HomeNet", password: "secret" },
      await createAdminToken(),
    );
    expect(await res.json()).toEqual({
      success: false,
      error: "Failed to connect to the network",
    });
  });
  it("reports a retriable busy result when a provisioning window holds the lock", async () => {
    runWifiCtl.mockRejectedValue(new WifiCtlBusyError());
    const res = await post(
      { ssid: "HomeNet", password: "secret" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: false,
      error: "Another network operation is in progress. Please try again.",
      busy: true,
    });
  });
  it("returns the real reason when the helper cannot run", async () => {
    runWifiCtl.mockRejectedValue(new Error("sudo: a password is required"));
    const res = await post(
      { ssid: "HomeNet", password: "secret" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: false,
      error: "Test failed: sudo: a password is required",
    });
  });
  it("returns the text of a non-Error failure from the helper", async () => {
    runWifiCtl.mockRejectedValue("helper exploded");
    const res = await post(
      { ssid: "HomeNet", password: "secret" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: false,
      error: "Test failed: helper exploded",
    });
  });
  it("returns 400 for an invalid body and does not call the helper", async () => {
    const res = await post({ password: "x" }, await createAdminToken());
    expect(res.status).toBe(400);
    expect(runWifiCtl).not.toHaveBeenCalled();
  });
  it("returns 400, not 500, for a body that is not JSON", async () => {
    const res = await post("{not json", await createAdminToken());
    expect(res.status).toBe(400);
  });
  it("returns 401 without an admin token and never calls the helper", async () => {
    const res = await post({ ssid: "x", password: "y" });
    expect(res.status).toBe(401);
    expect(runWifiCtl).not.toHaveBeenCalled();
  });
  it("answers success:false (200) when WiFi management is unavailable", async () => {
    isWifiManagementAvailable.mockResolvedValue(false);
    const res = await post(
      { ssid: "x", password: "y" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: false,
      error: "WiFi management not available on this device",
    });
    expect(runWifiCtl).not.toHaveBeenCalled();
  });
});
