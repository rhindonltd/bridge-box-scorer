import { describe, it, expect } from "vitest";

import { success } from "./success";

describe("success", () => {
  it("wraps a result in a { success: true, result } JSON response", async () => {
    const res = success({ id: 1, name: "x" });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { id: 1, name: "x" },
    });
  });

  it("passes primitive results through", async () => {
    await expect(success("ok").json()).resolves.toEqual({
      success: true,
      result: "ok",
    });
  });

  const pairs = [{ player1: { firstName: "Ann", nationalId: "1001" } }];

  it("removes players' EBU numbers from the result", async () => {
    await expect(success({ pairs }).json()).resolves.toEqual({
      success: true,
      result: { pairs: [{ player1: { firstName: "Ann" } }] },
    });
  });

  it("keeps them when asked (player search returns the typed number)", async () => {
    await expect(
      success(pairs, { keepNationalIds: true }).json(),
    ).resolves.toEqual({ success: true, result: pairs });
  });
});
