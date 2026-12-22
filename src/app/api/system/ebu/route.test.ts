import { apiRequest, createAdminToken } from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { getEbuCredentials } from "@/db/system/queries/ebu-credentials";
import { findClub } from "@/db/system/queries/find-club";
import { findSetting } from "@/db/system/queries/settings";
import { GET, POST } from "./route";
function post(body: unknown, token?: string) {
  return POST(
    apiRequest("/api/system/ebu", {
      method: "POST",
      headers: token ? { "x-admin-token": token } : {},
      body,
    }),
  );
}
async function status() {
  const res = await GET(apiRequest("/api/system/ebu"));
  return (await res.json()) as {
    success: boolean;
    result: { configured: boolean; ebuNumber: string | null };
  };
}
// The tests share one system database, so they run in order and each one
// states the saved details it relies on.
describe("/api/system/ebu", () => {
  it("GET reports nothing configured before anything is saved", async () => {
    expect(await status()).toEqual({
      success: true,
      result: { configured: false, ebuNumber: null },
    });
  });
  it("saves the club record and the EBU login together", async () => {
    const res = await post(
      { clubName: "  Anytown BC ", ebuNumber: " 1234 ", password: "secret" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await findClub()).toMatchObject({
      name: "Anytown BC",
      clubNumber: "1234",
    });
    expect(await getEbuCredentials()).toEqual({
      ebuNumber: "1234",
      password: "secret",
    });
    const body = await status();
    expect(body.result).toEqual({ configured: true, ebuNumber: "1234" });
    expect(JSON.stringify(body)).not.toContain("secret");
    // The stored value is encrypted, not the plain password.
    expect(await findSetting("ebu_password_enc")).not.toContain("secret");
  });
  it("saves the club and number without a password, keeping the stored password", async () => {
    const res = await post(
      { clubName: "Anytown BC", ebuNumber: "5678", password: "" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await findClub()).toMatchObject({
      name: "Anytown BC",
      clubNumber: "5678",
    });
    expect(await getEbuCredentials()).toEqual({
      ebuNumber: "5678",
      password: "secret",
    });
  });
  it("leaves the club record alone when no club name is sent", async () => {
    const res = await post(
      { ebuNumber: "9999", password: "newsecret" },
      await createAdminToken(),
    );
    expect(res.status).toBe(200);
    expect(await findClub()).toMatchObject({ clubNumber: "5678" });
    expect(await getEbuCredentials()).toEqual({
      ebuNumber: "9999",
      password: "newsecret",
    });
  });
  it("rejects a blank club name and saves nothing", async () => {
    const res = await post(
      { clubName: "   ", ebuNumber: "1111", password: "" },
      await createAdminToken(),
    );
    expect(res.status).toBe(400);
    expect((await status()).result.ebuNumber).toBe("9999");
    expect(await findClub()).toMatchObject({ clubNumber: "5678" });
  });
  it("rejects a missing EBU number", async () => {
    const res = await post(
      { clubName: "Other BC", password: "" },
      await createAdminToken(),
    );
    expect(res.status).toBe(400);
    expect(await findClub()).toMatchObject({ name: "Anytown BC" });
  });
  it("returns 400, not 500, for a body that is not JSON", async () => {
    const res = await post("{not json", await createAdminToken());
    expect(res.status).toBe(400);
  });
  it("returns 401 without an admin token and saves nothing", async () => {
    const res = await post({
      clubName: "Intruder BC",
      ebuNumber: "0000",
      password: "",
    });
    expect(res.status).toBe(401);
    expect((await status()).result.ebuNumber).toBe("9999");
    expect(await findClub()).toMatchObject({ name: "Anytown BC" });
  });
});
