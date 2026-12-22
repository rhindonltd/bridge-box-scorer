import { apiRequest, createAdminToken } from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { GET, POST } from "./route";
function post(body: unknown, token?: string) {
  return POST(
    apiRequest("/api/system/club", {
      method: "POST",
      headers: token ? { "x-admin-token": token } : {},
      body,
    }),
  );
}
async function club() {
  const res = await GET(apiRequest("/api/system/club"));
  const body = (await res.json()) as {
    success: boolean;
    result: { club: { name: string; clubNumber: string } | null };
  };
  return body.result.club;
}
// The tests share one system database, so they run in order.
describe("/api/system/club", () => {
  it("GET returns no club before one is saved", async () => {
    expect(await club()).toBeNull();
  });
  it("POST saves the club and GET returns it", async () => {
    const res = await post(
      { name: "New Club", clubNumber: "999" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await club()).toMatchObject({ name: "New Club", clubNumber: "999" });
  });
  it("POST again replaces the saved club", async () => {
    const res = await post(
      { name: "Renamed Club", clubNumber: "1000" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await club()).toMatchObject({
      name: "Renamed Club",
      clubNumber: "1000",
    });
  });
  it("POST returns 400 for an invalid body and keeps the saved club", async () => {
    const res = await post({ name: "Half Club" }, await createAdminToken());
    expect(res.status).toBe(400);
    expect(await club()).toMatchObject({ name: "Renamed Club" });
  });
  it("POST returns 400, not 500, for a body that is not JSON", async () => {
    const res = await post("{not json", await createAdminToken());
    expect(res.status).toBe(400);
  });
  it("POST returns 401 without an admin token and keeps the saved club", async () => {
    const res = await post({ name: "Intruder", clubNumber: "1" });
    expect(res.status).toBe(401);
    expect(await club()).toMatchObject({ name: "Renamed Club" });
  });
});
