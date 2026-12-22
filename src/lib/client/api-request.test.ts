import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ApiError, apiRequest } from "./api-request";
import { setDirectorToken } from "../director-token";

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
});
