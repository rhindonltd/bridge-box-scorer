import { apiRequest } from "@/db/test/route-fixture";
import { describe, it, expect, vi } from "vitest";
// The BridgeWebs website is the outside world: only its client is replaced.
vi.mock("@/lib/bridgewebs/client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/bridgewebs/client")>();
  return { ...actual, fetchEventsForDay: vi.fn() };
});
import { fetchEventsForDay } from "@/lib/bridgewebs/client";
import { saveBridgewebsCredentials } from "@/db/system/actions/save-bridgewebs-credentials";
import { GET } from "./route";

function events(query = "?date=2026-09-17") {
  return GET(apiRequest(`/api/games/bridgewebs/events${query}`));
}

// The credentials live in the one system database for this file, so the tests
// run in order: not configured first, then configured.
describe("GET /api/games/bridgewebs/events", () => {
  it("returns 400 for a missing or malformed date", async () => {
    for (const query of ["", "?date=", "?date=17-09-2026", "?date=20260917"]) {
      const res = await events(query);
      expect(res.status).toBe(400);
    }
    expect(fetchEventsForDay).not.toHaveBeenCalled();
  });

  it("returns configured:false with no events, and calls nobody, when credentials are absent", async () => {
    const res = await events();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { configured: false, events: [] },
    });
    expect(fetchEventsForDay).not.toHaveBeenCalled();
  });

  it("fetches events for the day (date as YYYYMMDD, saved password decrypted) when configured", async () => {
    await saveBridgewebsCredentials("myclub", "secret");
    vi.mocked(fetchEventsForDay).mockResolvedValueOnce([
      { id: "1", title: "Duplicate Pairs" },
    ]);

    const res = await events();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: {
        configured: true,
        events: [{ id: "1", title: "Duplicate Pairs" }],
      },
    });
    expect(fetchEventsForDay).toHaveBeenCalledWith(
      "myclub",
      "secret",
      "20260917",
    );
  });

  it("returns configured:true with no events when the remote call fails", async () => {
    await saveBridgewebsCredentials("myclub", "secret");
    vi.mocked(fetchEventsForDay).mockRejectedValueOnce(
      new Error("network down"),
    );

    const res = await events();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      result: { configured: true, events: [] },
    });
  });
});
