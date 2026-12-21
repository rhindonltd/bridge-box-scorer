import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  fetcher,
  postFetcher,
  unwrapFetcher,
  directorFetcher,
} from "./fetcher";
import { setDirectorToken } from "./director-token";

describe("fetcher", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls fetch with the URL and returns parsed JSON", async () => {
    const mockData = { id: 1, name: "Test" };
    const mockResponse = {
      ok: true,
      // fetcher unwraps the `{ success, result }` API envelope and returns `result`.
      json: vi.fn().mockResolvedValue({ success: true, result: mockData }),
    };
    vi.mocked(fetch).mockResolvedValue(mockResponse as any);

    const result = await fetcher("/api/test");

    expect(fetch).toHaveBeenCalledWith("/api/test");
    expect(result).toEqual(mockData);
  });

  it("throws an error when response is not ok", async () => {
    const mockResponse = {
      ok: false,
      status: 404,
      statusText: "Not Found",
    };
    vi.mocked(fetch).mockResolvedValue(mockResponse as any);

    await expect(fetcher("/api/missing")).rejects.toThrow(
      "Fetch failed: 404 Not Found",
    );
  });

  it("attaches status code to the error", async () => {
    const mockResponse = {
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
    };
    vi.mocked(fetch).mockResolvedValue(mockResponse as any);

    try {
      await fetcher("/api/broken");
    } catch (err: unknown) {
      expect((err as { status: number }).status).toBe(500);
    }
  });

  it("propagates network errors", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("Network error"));

    await expect(fetcher("/api/fail")).rejects.toThrow("Network error");
  });
});

describe("postFetcher", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("issues a POST request and returns the unwrapped result", async () => {
    const mockData = { networks: ["home", "office"] };
    const mockResponse = {
      ok: true,
      json: vi.fn().mockResolvedValue({ success: true, result: mockData }),
    };
    vi.mocked(fetch).mockResolvedValue(mockResponse as any);

    const result = await postFetcher("/api/wifi/scan");

    expect(fetch).toHaveBeenCalledWith("/api/wifi/scan", { method: "POST" });
    expect(result).toEqual(mockData);
  });

  it("throws an error when response is not ok", async () => {
    const mockResponse = {
      ok: false,
      status: 404,
      statusText: "Not Found",
    };
    vi.mocked(fetch).mockResolvedValue(mockResponse as any);

    await expect(postFetcher("/api/missing")).rejects.toThrow(
      "Fetch failed: 404 Not Found",
    );
  });

  it("attaches status code to the error", async () => {
    const mockResponse = {
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
    };
    vi.mocked(fetch).mockResolvedValue(mockResponse as any);

    try {
      await postFetcher("/api/broken");
      throw new Error("should have thrown");
    } catch (err: unknown) {
      expect((err as { status: number }).status).toBe(503);
    }
  });
});

describe("unwrapFetcher", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the named field from the result envelope", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, result: { game: { id: "g1" } } }),
      }),
    );
    await expect(
      unwrapFetcher<{ id: string }>("game")("/api/g"),
    ).resolves.toEqual({ id: "g1" });
  });
});

describe("directorFetcher", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the game's director token and unwraps the result", async () => {
    setDirectorToken("g1", "tok-1");
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ success: true, result: { n: 1 } }),
    } as any);
    await expect(directorFetcher("g1")("/api/x")).resolves.toEqual({ n: 1 });
    expect(fetch).toHaveBeenCalledWith("/api/x", {
      headers: { "x-director-token": "tok-1" },
    });
  });

  it("sends an empty token when this device holds none", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ success: true, result: null }),
    } as any);
    await directorFetcher("g1")("/api/x");
    expect(fetch).toHaveBeenCalledWith("/api/x", {
      headers: { "x-director-token": "" },
    });
  });

  it("throws with the status when the server refuses", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
    } as any);
    await expect(directorFetcher("g1")("/api/x")).rejects.toMatchObject({
      status: 401,
    });
  });

  it("composes with unwrapFetcher to read one field", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: vi
        .fn()
        .mockResolvedValue({ success: true, result: { roster: [1, 2] } }),
    } as any);
    await expect(
      unwrapFetcher<number[]>("roster", directorFetcher("g1"))("/api/x"),
    ).resolves.toEqual([1, 2]);
  });
});
