import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/db/system/actions/purge-login-sessions", () => ({
  purgeExpiredLoginSessions: vi.fn(),
}));
vi.mock("@/lib/log", () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

import { purgeExpiredLoginSessions } from "@/db/system/actions/purge-login-sessions";
import { logger } from "@/lib/log";
import { startSessionPurge } from "./session-purge";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("startSessionPurge", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.mocked(purgeExpiredLoginSessions).mockResolvedValue(0);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sweeps once at startup and then every day", async () => {
    startSessionPurge();
    expect(purgeExpiredLoginSessions).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(DAY_MS);
    expect(purgeExpiredLoginSessions).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(DAY_MS);
    expect(purgeExpiredLoginSessions).toHaveBeenCalledTimes(3);
  });

  it("logs how many sessions it removed, and stays quiet when none", async () => {
    vi.mocked(purgeExpiredLoginSessions).mockResolvedValueOnce(3);
    startSessionPurge();
    await vi.advanceTimersByTimeAsync(0);
    expect(logger.info).toHaveBeenCalledWith(
      { deleted: 3 },
      "Purged expired login sessions",
    );
    vi.mocked(logger.info).mockClear();
    await vi.advanceTimersByTimeAsync(DAY_MS);
    expect(logger.info).not.toHaveBeenCalled();
  });

  it("logs a failed sweep and tries again at the next interval", async () => {
    vi.mocked(purgeExpiredLoginSessions).mockRejectedValueOnce(
      new Error("db locked"),
    );
    startSessionPurge();
    await vi.advanceTimersByTimeAsync(0);
    expect(logger.error).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(DAY_MS);
    expect(purgeExpiredLoginSessions).toHaveBeenCalledTimes(2);
  });
});
