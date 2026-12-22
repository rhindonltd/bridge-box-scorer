import { apiRequest, createAdminToken } from "@/db/test/route-fixture";
import { describe, it, expect, vi, beforeEach } from "vitest";
// The sudo helper is the outside world: record the call instead of running it.
const { execFile } = vi.hoisted(() => ({ execFile: vi.fn() }));
vi.mock("child_process", async (importActual) => {
  const actual = await importActual<typeof import("child_process")>();
  return { ...actual, execFile, default: { ...actual, execFile } };
});
import { POST } from "./route";
function post(token?: string) {
  return POST(
    apiRequest("/api/system/cloud-sync", {
      method: "POST",
      headers: token ? { "x-admin-token": token } : {},
    }),
  );
}
describe("POST /api/system/cloud-sync", () => {
  beforeEach(() => {
    execFile.mockClear();
  });
  it("starts the sudo helper for an admin and answers straight away", async () => {
    const res = await post(await createAdminToken());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      result: { message: "Cloud sync started" },
    });
    expect(execFile).toHaveBeenCalledWith(
      "sudo",
      ["-n", "/usr/local/bridgebox/bin/cloud-sync-now.sh"],
      expect.any(Function),
    );
  });
  it("still answers 200 when the helper fails to start", async () => {
    execFile.mockImplementationOnce(
      (_cmd: string, _args: string[], cb: (err: Error) => void) =>
        cb(new Error("sudo: a password is required")),
    );
    const res = await post(await createAdminToken());
    expect(res.status).toBe(200);
  });
  it("returns 401 without starting the helper when there is no token", async () => {
    const res = await post();
    expect(res.status).toBe(401);
    expect(execFile).not.toHaveBeenCalled();
  });
  it("returns 401 without starting the helper for an unknown token", async () => {
    const res = await post("stale");
    expect(res.status).toBe(401);
    expect(execFile).not.toHaveBeenCalled();
  });
});
