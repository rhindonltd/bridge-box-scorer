import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/client/director-token", () => ({
  getDirectorToken: vi.fn(() => "director-tok"),
}));

import { getDirectorToken } from "@/lib/client/director-token";

import {
  createSection,
  splitSection,
  renameSection,
  deleteSection,
  updateSectionTables,
  saveSectionMovement,
} from "./sections";

const okResponse = {
  ok: true,
  json: async () => ({ success: true, result: {} }),
};

describe("sections client (HTTP)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn().mockResolvedValue(okResponse);
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function lastCall() {
    const [url, init] = fetchMock.mock.calls[0];
    return { url, init, body: init.body ? JSON.parse(init.body) : undefined };
  }

  it("createSection POSTs to /sections with the header and body", async () => {
    await createSection("g1", "A", 8, "North");
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections");
    expect(init.method).toBe("POST");
    expect(init.headers["x-director-token"]).toBe("director-tok");
    expect(body).toEqual({ section: "A", label: "North", tables: 8 });
  });

  it("renameSection PATCHes /sections/[section]", async () => {
    await renameSection("g1", "A", "Red Room");
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A");
    expect(init.method).toBe("PATCH");
    expect(body).toEqual({ label: "Red Room" });
  });

  it("deleteSection DELETEs /sections/[section] with no body", async () => {
    await deleteSection("g1", "B");
    const { url, init } = lastCall();
    expect(url).toBe("/api/games/g1/sections/B");
    expect(init.method).toBe("DELETE");
    expect(init.body).toBeUndefined();
  });

  it("updateSectionTables PUTs /sections/[section]/tables", async () => {
    await updateSectionTables("g1", "A", 12);
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/tables");
    expect(init.method).toBe("PUT");
    expect(body).toEqual({ tables: 12 });
  });

  it("saveSectionMovement PUTs the movement to /sections/[section]/movement", async () => {
    const movement = {
      source: "MITCHELL" as const,
      mitchell: { tables: 8, rounds: 8, boardsPerRound: 2 },
    };
    await saveSectionMovement("g1", "A", movement);
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/A/movement");
    expect(init.method).toBe("PUT");
    expect(body).toEqual({ movement });
  });

  it("saveSectionMovement clears the movement with null", async () => {
    await saveSectionMovement("g1", "A", null);
    expect(lastCall().body).toEqual({ movement: null });
  });

  it("splitSection POSTs to /sections/split with the input", async () => {
    const input = { from: "A", newSection: "B", tablesToNewSection: 3 };
    await splitSection("g1", input);
    const { url, init, body } = lastCall();
    expect(url).toBe("/api/games/g1/sections/split");
    expect(init.method).toBe("POST");
    expect(body).toEqual(input);
  });

  it("throws the server error message on a non-ok response", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ success: false, error: "Section A already exists" }),
    });

    await expect(createSection("g1", "A", 8)).rejects.toThrow(
      "Section A already exists",
    );
  });

  it("falls back to the default message when the error body cannot be parsed", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => {
        throw new Error("not json");
      },
    });

    await expect(deleteSection("g1", "A")).rejects.toThrow("Request failed");
  });

  it("sends an empty token header when no director token is stored", async () => {
    vi.mocked(getDirectorToken).mockReturnValueOnce(null);
    await deleteSection("g1", "A");
    const { init } = lastCall();
    expect(init.headers["x-director-token"]).toBe("");
  });
});
