import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/db/system/queries/find-login-session", () => ({
  findLoginSession: vi.fn(),
}));

vi.mock("@/db/system/actions/touch-login-session", () => ({
  touchLoginSession: vi.fn(),
}));
vi.mock("@/lib/log", () => ({
  logger: { error: vi.fn(), warn: vi.fn() },
}));
import { findLoginSession } from "@/db/system/queries/find-login-session";
import { touchLoginSession } from "@/db/system/actions/touch-login-session";
import { logger } from "@/lib/log";
import { DIRECTOR_IDLE_LIMIT_MS } from "@/model/session-policy";
import { validateDirectorToken } from "./validate-director-token";

describe("validateDirectorToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns false when no token provided", () => {
    expect(validateDirectorToken(undefined, "game-1")).toBe(false);
    expect(validateDirectorToken(null, "game-1")).toBe(false);
  });

  it("returns true when token resolves to a DIRECTOR session for the correct game", () => {
    vi.mocked(findLoginSession).mockReturnValue({
      token: "valid-token",
      role: "DIRECTOR",
      gameId: "game-1",
    } as any);

    expect(validateDirectorToken("valid-token", "game-1")).toBe(true);
  });

  it("returns false when token resolves to a non-DIRECTOR session", () => {
    vi.mocked(findLoginSession).mockReturnValue({
      token: "player-token",
      role: "PLAYER",
      gameId: "game-1",
    } as any);

    expect(validateDirectorToken("player-token", "game-1")).toBe(false);
  });

  it("returns false when session is null", () => {
    vi.mocked(findLoginSession).mockReturnValue(null);

    expect(validateDirectorToken("unknown-token", "game-1")).toBe(false);
  });

  it("returns false when token is for a different game", () => {
    vi.mocked(findLoginSession).mockReturnValue({
      token: "valid-token",
      role: "DIRECTOR",
      gameId: "game-2",
    } as any);

    expect(validateDirectorToken("valid-token", "game-1")).toBe(false);
  });

  it("returns false when session gameId is null (no global director)", () => {
    // A director token must be bound to a concrete game; a null-gameId session
    // must not act as a master key for every game.
    vi.mocked(findLoginSession).mockReturnValue({
      token: "valid-token",
      role: "DIRECTOR",
      gameId: null,
    } as any);

    expect(validateDirectorToken("valid-token", "game-1")).toBe(false);
  });

  it("returns false, and logs why, when findLoginSession throws", () => {
    const failure = new Error("DB failure");
    vi.mocked(findLoginSession).mockImplementation(() => {
      throw failure;
    });
    expect(validateDirectorToken("crash-token", "game-1")).toBe(false);
    expect(logger.error).toHaveBeenCalledWith(
      { err: failure, gameId: "game-1" },
      "Director token validation failed",
    );
  });

  describe("session expiry", () => {
    const sessionUsed = (msAgo: number) =>
      ({
        token: "tok",
        role: "DIRECTOR",
        gameId: "game-1",
        createdAt: new Date(Date.now() - msAgo).toISOString(),
        lastUsedAt: new Date(Date.now() - msAgo).toISOString(),
      }) as never;

    it("refuses a session idle for longer than the director limit", () => {
      vi.mocked(findLoginSession).mockReturnValue(
        sessionUsed(DIRECTOR_IDLE_LIMIT_MS + 60_000),
      );
      expect(validateDirectorToken("tok", "game-1")).toBe(false);
      expect(touchLoginSession).not.toHaveBeenCalled();
    });

    it("accepts a recently used session without writing to the database", () => {
      vi.mocked(findLoginSession).mockReturnValue(sessionUsed(60_000));
      expect(validateDirectorToken("tok", "game-1")).toBe(true);
      expect(touchLoginSession).not.toHaveBeenCalled();
    });

    it("restarts the idle clock when the last use is stale", () => {
      vi.mocked(findLoginSession).mockReturnValue(sessionUsed(60 * 60 * 1000));
      expect(validateDirectorToken("tok", "game-1")).toBe(true);
      expect(touchLoginSession).toHaveBeenCalledWith("tok");
    });

    it("still accepts a valid session when the refresh write fails", () => {
      const failure = new Error("readonly");
      vi.mocked(findLoginSession).mockReturnValue(sessionUsed(60 * 60 * 1000));
      vi.mocked(touchLoginSession).mockImplementation(() => {
        throw failure;
      });
      expect(validateDirectorToken("tok", "game-1")).toBe(true);
      expect(logger.warn).toHaveBeenCalledWith(
        { err: failure },
        "Could not refresh director session",
      );
    });
  });
});
