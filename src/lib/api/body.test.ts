import { describe, it, expect } from "vitest";
import { z } from "zod";
import { parseJsonBody } from "./body";

const schema = z.object({ key: z.string().min(4) });
const post = (body: string) =>
  new Request("http://x", { method: "POST", body });

describe("parseJsonBody", () => {
  it("returns the parsed body when it matches the schema", async () => {
    const result = await parseJsonBody(post('{"key":"abcd"}'), {
      bodySchema: schema,
    });
    expect(result).toEqual({ ok: true, body: { key: "abcd" } });
  });

  it("does nothing when the route declares no schema", async () => {
    const result = await parseJsonBody(post("not json"), {});
    expect(result).toEqual({ ok: true, body: undefined });
  });

  it("answers 400 for a body that fails the schema", async () => {
    const result = await parseJsonBody(post('{"key":"x"}'), {
      bodySchema: schema,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(400);
    await expect(result.response.json()).resolves.toEqual({
      success: false,
      error: "Invalid request",
    });
  });

  it("answers 400, not a server error, for malformed or empty JSON", async () => {
    for (const raw of ["{not json", ""]) {
      const result = await parseJsonBody(post(raw), { bodySchema: schema });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(400);
    }
  });

  it("uses the route's own message when it gives one", async () => {
    const result = await parseJsonBody(post("{}"), {
      bodySchema: schema,
      invalidBodyMessage: "Admin key must be at least 4 characters",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    await expect(result.response.json()).resolves.toMatchObject({
      error: "Admin key must be at least 4 characters",
    });
  });
});
