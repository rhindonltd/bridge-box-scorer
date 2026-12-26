import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockGet, mockSelect } = vi.hoisted(() => {
  const mockGet = vi.fn();
  const mockWhere = vi.fn(() => ({ get: mockGet }));
  const mockFrom = vi.fn(() => ({ where: mockWhere }));
  const mockSelect = vi.fn(() => ({ from: mockFrom }));
  return { mockGet, mockSelect };
});

vi.mock("@/db/system", () => ({ getDb: () => ({ select: mockSelect }) }));

import { findLoginSession } from "./find-login-session";

describe("findLoginSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the session when found", () => {
    const session = { token: "abc", gameId: "g1", role: "director" };
    mockGet.mockReturnValue(session);
    expect(findLoginSession("abc")).toEqual(session);
    expect(mockSelect).toHaveBeenCalled();
  });

  it("returns null when no session is found (undefined from get)", () => {
    mockGet.mockReturnValue(undefined);
    expect(findLoginSession("nonexistent")).toBeNull();
  });
});
