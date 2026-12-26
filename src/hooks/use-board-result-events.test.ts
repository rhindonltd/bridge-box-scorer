import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/client/socket", () => ({ getSocket: vi.fn() }));

import { seatSection } from "./use-board-result-events";

describe("seatSection", () => {
  it("reads the section from a seat id", () => {
    expect(seatSection("B3NS")).toBe("B");
  });

  it("is null for a malformed seat", () => {
    expect(seatSection("not-a-seat")).toBeNull();
  });
});
