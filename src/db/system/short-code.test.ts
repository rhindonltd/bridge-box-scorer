import { describe, it, expect, vi } from "vitest";

vi.mock("crypto", async (importOriginal) => {
  const real = await importOriginal<typeof import("crypto")>();
  return { ...real, randomInt: vi.fn(real.randomInt) };
});

import { randomInt } from "crypto";
import { generateShortCode } from "./short-code";

describe("generateShortCode", () => {
  it("makes 6 readable characters, never 0, O, 1, I or L", () => {
    for (let i = 0; i < 200; i++) {
      expect(generateShortCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    }
  });

  it("takes every character from the secure generator", () => {
    vi.mocked(randomInt).mockClear();
    generateShortCode();
    expect(randomInt).toHaveBeenCalledTimes(6);
    expect(randomInt).toHaveBeenCalledWith(31);
  });
});
