import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { lastPromptedRound, markRoundPrompted } from "./swiss-draw-prompt-seen";

describe("swiss draw prompt memory", () => {
  beforeEach(() => localStorage.clear());

  it("starts at round 0 for a game this device has not been asked about", () => {
    expect(lastPromptedRound("g1")).toBe(0);
  });

  it("remembers the highest round asked about, per game", () => {
    markRoundPrompted("g1", 2);
    markRoundPrompted("g1", 1);
    markRoundPrompted("g2", 5);
    expect(lastPromptedRound("g1")).toBe(2);
    expect(lastPromptedRound("g2")).toBe(5);
  });

  it("ignores a stored value that is not a round number", () => {
    localStorage.setItem("swiss-draw-prompt:g1", "nonsense");
    expect(lastPromptedRound("g1")).toBe(0);
  });

  describe("without localStorage (server-side rendering)", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("reports round 0 and stores nothing", () => {
      vi.stubGlobal("localStorage", undefined);
      expect(lastPromptedRound("g1")).toBe(0);
      expect(() => markRoundPrompted("g1", 2)).not.toThrow();
    });
  });
});
