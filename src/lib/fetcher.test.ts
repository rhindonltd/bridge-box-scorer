import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetcher, unwrapFetcher, directorFetcher } from "./fetcher";
import { setDirectorToken } from "./director-token";
import { ApiError, NETWORK_ERROR_MESSAGE } from "./client/api-request";

/** A JSON response with the given HTTP status. */
function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("fetcher", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the result from the envelope", async () => {
    vi.mocked(fetch).mockResolvedValue(
      respond({ success: true, result: { id: 1 } }),
    );
    await expect(fetcher("/api/test")).resolves.toEqual({ id: 1 });
    expect(fetch).toHaveBeenCalledWith(
      "/api/test",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("throws the server's message with the HTTP status", async () => {
    vi.mocked(fetch).mockResolvedValue(
      respond({ success: false, error: "Game not found" }, 404),
    );
    const err = await fetcher("/api/games/x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ message: "Game not found", status: 404 });
  });

  it("falls back to a general message when the server gives none", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("oops", { status: 500 }));
    await expect(fetcher("/api/broken")).rejects.toMatchObject({
      message: "Couldn't load this from the Bridge Box. Please try again.",
      status: 500,
    });
  });

  it("treats a refusal sent with HTTP 200 as a failure", async () => {
    vi.mocked(fetch).mockResolvedValue(
      respond({ success: false, error: "WiFi is not available" }),
    );
    await expect(fetcher("/api/system/wifi")).rejects.toMatchObject({
      message: "WiFi is not available",
    });
  });

  it("says so when the server can't be reached", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(fetcher("/api/test")).rejects.toMatchObject({
      message: NETWORK_ERROR_MESSAGE,
      status: 0,
    });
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

  it("sends this device's director token for the game", async () => {
    setDirectorToken("g1", "dir-tok");
    vi.mocked(fetch).mockResolvedValue(respond({ success: true, result: 7 }));
    await expect(directorFetcher<number>("g1")("/api/x")).resolves.toBe(7);
    const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
    expect(init.headers).toMatchObject({ "x-director-token": "dir-tok" });
  });

  it("sends an empty token when this device isn't the game's director", async () => {
    vi.mocked(fetch).mockResolvedValue(respond({ success: true, result: 7 }));
    await directorFetcher("g2")("/api/x");
    const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
    expect(init.headers).toMatchObject({ "x-director-token": "" });
  });
});

describe("unwrapFetcher", () => {
  it("reads one named field of the result", async () => {
    const base = vi.fn().mockResolvedValue({ game: { gameId: "g1" } });
    await expect(unwrapFetcher("game", base)("/api/games/g1")).resolves.toEqual(
      { gameId: "g1" },
    );
    expect(base).toHaveBeenCalledWith("/api/games/g1");
  });

  it("uses the plain fetcher by default", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          respond({ success: true, result: { games: [1, 2] } }),
        ),
    );
    await expect(unwrapFetcher("games")("/api/games")).resolves.toEqual([1, 2]);
    vi.unstubAllGlobals();
  });
});
