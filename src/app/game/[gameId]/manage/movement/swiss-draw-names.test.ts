import { describe, it, expect } from "vitest";
import { shortPairLabel } from "./swiss-draw-names";

describe("shortPairLabel", () => {
  it("joins the two players' first names", () => {
    expect(shortPairLabel(1, ["Ann One", "Bob Two"])).toBe("Ann & Bob");
  });

  it("falls back to the pair number for a pair with no names", () => {
    // Regression: this used to read "Pair & ".
    expect(shortPairLabel(3, ["Pair 3", ""])).toBe("Pair 3");
  });

  it("falls back to the pair number when the first player is unknown", () => {
    expect(shortPairLabel(5, ["—", "Bob Two"])).toBe("Pair 5");
  });

  it("keeps a known first player with an unknown partner", () => {
    expect(shortPairLabel(2, ["Ann One", "—"])).toBe("Ann & —");
  });
});
