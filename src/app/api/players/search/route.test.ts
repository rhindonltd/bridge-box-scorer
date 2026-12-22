import { apiRequest } from "@/db/test/route-fixture";
import { beforeAll, describe, it, expect } from "vitest";
import { getDb } from "@/db/players";
import { players } from "@/db/players/schema";
import { GET } from "./route";

function search(q?: string) {
  const query = q === undefined ? "" : `?q=${encodeURIComponent(q)}`;
  return GET(apiRequest(`/api/players/search${query}`));
}

beforeAll(async () => {
  const db = await getDb();
  await db.insert(players).values([
    { ebuNumber: 123, firstName: "Alice", lastName: "Adams" },
    { ebuNumber: 456, firstName: "Bob", lastName: "Brown" },
  ]);
});

describe("GET /api/players/search", () => {
  it("returns an empty list for a missing or blank query", async () => {
    for (const q of [undefined, "", "   "]) {
      const res = await search(q);
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ success: true, result: [] });
    }
  });

  it("returns an empty list for a non-numeric query, even a player's name", async () => {
    const res = await search("alice");
    await expect(res.json()).resolves.toEqual({ success: true, result: [] });
  });

  it("finds the player with that EBU number, in the new-player shape", async () => {
    const res = await search("123");
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: [{ firstName: "Alice", lastName: "Adams", nationalId: "123" }],
    });
  });

  it("ignores spaces around the number", async () => {
    const res = await search(" 456 ");
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: [{ firstName: "Bob", lastName: "Brown", nationalId: "456" }],
    });
  });

  it("returns an empty list for an EBU number nobody has", async () => {
    const res = await search("999999");
    await expect(res.json()).resolves.toEqual({ success: true, result: [] });
  });
});
