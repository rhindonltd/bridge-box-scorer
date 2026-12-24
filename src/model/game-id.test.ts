import { describe, it, expect } from "vitest";
import { isSafeGameId } from "./game-id";

describe("isSafeGameId", () => {
  it.each(["9f1c2b7e0a4d4c3b8e6f1a2b3c4d5e6f", "game-1", "g1", "A_b-9"])(
    "accepts %s",
    (id) => expect(isSafeGameId(id)).toBe(true),
  );

  it.each([
    "",
    "../system",
    "..",
    "a/b",
    "a\\b",
    "game.1",
    "x".repeat(65),
    "game 1",
  ])("refuses %j", (id) => expect(isSafeGameId(id)).toBe(false));
});
