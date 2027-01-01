import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  ADMIN_SESSION_EXPIRED_MESSAGE,
  ApiError,
  NETWORK_ERROR_MESSAGE,
  apiDownload,
  apiRequest,
  saveFile,
  userMessage,
} from "./api-request";
import { setDirectorToken } from "./director-token";
import { setPlayerToken } from "./player-token";
import { getAdminToken, setAdminToken } from "./admin-token";

function respond(status: number, body: unknown) {
  vi.mocked(fetch).mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response);
}

describe("apiRequest", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the result of a successful call", async () => {
    respond(200, { success: true, result: { code: "ABCD" } });
    await expect(
      apiRequest<{ code: string }>("/api/x", { errorMessage: "failed" }),
    ).resolves.toEqual({ code: "ABCD" });
  });

  it("makes a GET with no headers or body by default", async () => {
    respond(200, { success: true, result: null });
    await apiRequest("/api/x", { errorMessage: "failed" });
    expect(fetch).toHaveBeenCalledWith("/api/x", {
      method: "GET",
      headers: {},
      body: undefined,
    });
  });

  it("sends a JSON body with its content type", async () => {
    respond(200, { success: true, result: null });
    await apiRequest("/api/x", {
      method: "PATCH",
      body: { a: 1 },
      errorMessage: "failed",
    });
    expect(fetch).toHaveBeenCalledWith("/api/x", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: '{"a":1}',
    });
  });

  it("sends the game's director token when asked", async () => {
    setDirectorToken("g1", "tok-1");
    respond(200, { success: true, result: null });
    await apiRequest("/api/x", {
      method: "POST",
      asDirectorOf: "g1",
      errorMessage: "failed",
    });
    expect(fetch).toHaveBeenCalledWith(
      "/api/x",
      expect.objectContaining({ headers: { "x-director-token": "tok-1" } }),
    );
  });

  it("sends an empty director token when this device holds none", async () => {
    respond(200, { success: true, result: null });
    await apiRequest("/api/x", { asDirectorOf: "g1", errorMessage: "failed" });
    expect(fetch).toHaveBeenCalledWith(
      "/api/x",
      expect.objectContaining({ headers: { "x-director-token": "" } }),
    );
  });

  it("sends the token of the seat this device holds when asked", async () => {
    setPlayerToken("g1", { startingPosition: "A1NS", token: "seat-secret" });
    respond(200, { success: true, result: null });
    await apiRequest("/api/x", { asPlayerOf: "g1", errorMessage: "failed" });
    expect(fetch).toHaveBeenCalledWith(
      "/api/x",
      expect.objectContaining({ headers: { "x-player-token": "seat-secret" } }),
    );
  });

  it("sends an empty player token when this device holds no seat in the game", async () => {
    setPlayerToken("other", {
      startingPosition: "A1NS",
      token: "not-this-game",
    });
    respond(200, { success: true, result: null });
    await apiRequest("/api/x", { asPlayerOf: "g1", errorMessage: "failed" });
    expect(fetch).toHaveBeenCalledWith(
      "/api/x",
      expect.objectContaining({ headers: { "x-player-token": "" } }),
    );
  });

  it("throws an ApiError with the server's message and the status", async () => {
    respond(409, { success: false, error: "Game cannot be started" });
    const failure = await apiRequest("/api/x", {
      errorMessage: "fallback",
    }).catch((err) => err);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toBeInstanceOf(Error);
    expect(failure.message).toBe("Game cannot be started");
    expect(failure.status).toBe(409);
  });

  it("uses the fallback message when the response has no usable body", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 502,
      json: () => Promise.reject(new Error("not json")),
    } as Response);
    await expect(
      apiRequest("/api/x", { errorMessage: "Failed to save" }),
    ).rejects.toMatchObject({ message: "Failed to save", status: 502 });
  });

  it("resolves with undefined when a successful response has no body", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      status: 204,
      json: () => Promise.reject(new Error("empty")),
    } as Response);
    await expect(
      apiRequest("/api/x", { errorMessage: "failed" }),
    ).resolves.toBeUndefined();
  });

  it("sends this device's admin token when asked", async () => {
    setAdminToken("adm-1");
    respond(200, { success: true, result: null });
    await apiRequest("/api/x", { asAdmin: true, errorMessage: "failed" });
    expect(fetch).toHaveBeenCalledWith("/api/x", {
      method: "GET",
      headers: { "x-admin-token": "adm-1" },
      body: undefined,
    });
  });

  it("clears an ended admin session and says the session expired", async () => {
    setAdminToken("stale");
    respond(401, { success: false, error: "Unauthorized" });
    await expect(
      apiRequest("/api/x", { asAdmin: true, errorMessage: "failed" }),
    ).rejects.toMatchObject({
      message: ADMIN_SESSION_EXPIRED_MESSAGE,
      status: 401,
    });
    expect(getAdminToken()).toBeNull();
  });

  it("leaves the admin token alone on a 401 that is not an admin call", async () => {
    setAdminToken("adm-1");
    respond(401, { success: false, error: "Unauthorized" });
    await expect(
      apiRequest("/api/x", { asDirectorOf: "g1", errorMessage: "failed" }),
    ).rejects.toMatchObject({ message: "Unauthorized", status: 401 });
    expect(getAdminToken()).toBe("adm-1");
  });

  it("treats a 200 that says it failed as a refusal", async () => {
    respond(200, { success: false, error: "WiFi management not available" });
    await expect(
      apiRequest("/api/x", { errorMessage: "failed" }),
    ).rejects.toMatchObject({
      message: "WiFi management not available",
      status: 200,
    });
  });

  it("throws a network error when the server cannot be reached", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    const failure = apiRequest("/api/x", { errorMessage: "failed" });
    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({
      message: NETWORK_ERROR_MESSAGE,
      status: 0,
    });
  });
});

describe("apiDownload", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function file(disposition: string | null) {
    const blob = new Blob(["[Event]"]);
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(
        disposition ? { "Content-Disposition": disposition } : {},
      ),
      blob: () => Promise.resolve(blob),
    } as Response);
    return blob;
  }

  it("returns the file with the name the server gave it", async () => {
    const blob = file('attachment; filename="Monday_Pairs.pbn"');
    await expect(
      apiDownload("/api/games/g1/pbn", {
        errorMessage: "failed",
        fallbackFilename: "results.pbn",
      }),
    ).resolves.toEqual({ blob, filename: "Monday_Pairs.pbn" });
    expect(fetch).toHaveBeenCalledWith("/api/games/g1/pbn", {
      method: "GET",
      headers: {},
    });
  });
  it("sends this device's director token for a director-only file", async () => {
    localStorage.clear();
    setDirectorToken("g1", "dir-1");
    file(null);
    await apiDownload("/api/games/g1/usebio", {
      asDirectorOf: "g1",
      errorMessage: "failed",
      fallbackFilename: "results.xml",
    });
    expect(fetch).toHaveBeenCalledWith("/api/games/g1/usebio", {
      method: "GET",
      headers: { "x-director-token": "dir-1" },
    });
  });

  it("uses the fallback name when the server gives none", async () => {
    file(null);
    await expect(
      apiDownload("/api/x", {
        errorMessage: "failed",
        fallbackFilename: "r.xml",
      }),
    ).resolves.toMatchObject({ filename: "r.xml" });
  });

  it("throws the server's message when it refuses", async () => {
    respond(403, { success: false, error: "Not finalised" });
    await expect(
      apiDownload("/api/x", { errorMessage: "failed", fallbackFilename: "r" }),
    ).rejects.toMatchObject({ message: "Not finalised", status: 403 });
  });

  it("throws the fallback message for a refusal with no usable body", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.reject(new Error("not json")),
    } as Response);
    await expect(
      apiDownload("/api/x", { errorMessage: "No file", fallbackFilename: "r" }),
    ).rejects.toMatchObject({ message: "No file", status: 500 });
  });

  it("throws a network error when the server cannot be reached", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Load failed"));
    await expect(
      apiDownload("/api/x", { errorMessage: "failed", fallbackFilename: "r" }),
    ).rejects.toMatchObject({ message: NETWORK_ERROR_MESSAGE, status: 0 });
  });
});

describe("saveFile", () => {
  it("saves the file under its name through a temporary link", () => {
    const createObjectURL = vi.fn(() => "blob:1");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { ...URL, createObjectURL, revokeObjectURL });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe("results.pbn");
        expect(this.href).toBe("blob:1");
        expect(document.body.contains(this)).toBe(true);
      });
    const blob = new Blob(["x"]);

    saveFile({ blob, filename: "results.pbn" });

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:1");
    expect(document.querySelector("a[download]")).toBeNull();
    click.mockRestore();
    vi.unstubAllGlobals();
  });
});

describe("userMessage", () => {
  it("shows an ApiError's own message", () => {
    expect(userMessage(new ApiError("Club name is required", 400))).toBe(
      "Club name is required",
    );
  });

  it("shows a generic message for any other error", () => {
    expect(userMessage(new TypeError("x is undefined"))).toBe(
      "Something went wrong. Please try again.",
    );
  });
});
