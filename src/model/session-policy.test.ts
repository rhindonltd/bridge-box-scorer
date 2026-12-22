import { describe, it, expect } from "vitest";
import {
  ADMIN_IDLE_LIMIT_MS,
  DIRECTOR_IDLE_LIMIT_MS,
  TOUCH_INTERVAL_MS,
  expiryCutoffs,
  idleLimitMs,
  isSessionExpired,
  needsTouch,
} from "./session-policy";

const NOW = Date.parse("2026-06-01T12:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const director = (
  lastUsedAt: string | null,
  createdAt: string | null = null,
) => ({
  role: "DIRECTOR",
  createdAt,
  lastUsedAt,
});
const admin = (lastUsedAt: string | null, createdAt: string | null = null) => ({
  role: "ADMIN",
  createdAt,
  lastUsedAt,
});

describe("idleLimitMs", () => {
  it("is 12 hours for admin and 60 days for everything else", () => {
    expect(idleLimitMs("ADMIN")).toBe(12 * 60 * 60 * 1000);
    expect(idleLimitMs("DIRECTOR")).toBe(60 * 24 * 60 * 60 * 1000);
    expect(idleLimitMs("anything else")).toBe(DIRECTOR_IDLE_LIMIT_MS);
  });
});

describe("isSessionExpired", () => {
  it("keeps a director session until it has been idle for the limit", () => {
    expect(isSessionExpired(director(ago(DIRECTOR_IDLE_LIMIT_MS)), NOW)).toBe(
      false,
    );
    expect(
      isSessionExpired(director(ago(DIRECTOR_IDLE_LIMIT_MS + 1)), NOW),
    ).toBe(true);
  });

  it("expires an admin session much sooner than a director session", () => {
    const idle = ADMIN_IDLE_LIMIT_MS + 1;
    expect(isSessionExpired(admin(ago(idle)), NOW)).toBe(true);
    expect(isSessionExpired(director(ago(idle)), NOW)).toBe(false);
  });

  it("falls back to createdAt when lastUsedAt is missing", () => {
    expect(
      isSessionExpired(admin(null, ago(ADMIN_IDLE_LIMIT_MS + 1)), NOW),
    ).toBe(true);
    expect(isSessionExpired(admin(null, ago(1000)), NOW)).toBe(false);
  });

  it("treats a session with no timestamps as current", () => {
    expect(isSessionExpired(director(null, null), NOW)).toBe(false);
  });

  it("treats an unreadable timestamp as expired", () => {
    expect(isSessionExpired(director("not a date"), NOW)).toBe(true);
  });

  it("defaults to the current time", () => {
    expect(isSessionExpired(director(new Date().toISOString()))).toBe(false);
  });
});

describe("needsTouch", () => {
  it("touches a session that has never been stamped", () => {
    expect(needsTouch(director(null), NOW)).toBe(true);
  });

  it("touches only once the stamp is older than the touch interval", () => {
    expect(needsTouch(director(ago(TOUCH_INTERVAL_MS - 1)), NOW)).toBe(false);
    expect(needsTouch(director(ago(TOUCH_INTERVAL_MS)), NOW)).toBe(true);
  });

  it("touches a session whose stamp is unreadable", () => {
    expect(needsTouch(director("garbage"), NOW)).toBe(true);
  });

  it("defaults to the current time", () => {
    expect(needsTouch(director(new Date().toISOString()))).toBe(false);
  });
});

describe("expiryCutoffs", () => {
  it("gives the timestamp each role's idle limit before now", () => {
    expect(expiryCutoffs(NOW)).toEqual({
      director: new Date(NOW - DIRECTOR_IDLE_LIMIT_MS).toISOString(),
      admin: new Date(NOW - ADMIN_IDLE_LIMIT_MS).toISOString(),
    });
  });

  it("defaults to the current time", () => {
    const { admin: cutoff } = expiryCutoffs();
    expect(Date.parse(cutoff)).toBeLessThan(Date.now());
  });
});
