import { describe, it, expect } from "vitest";
import { failure } from "./failure";

describe("failure", () => {
  it("answers 400 with the error envelope by default", async () => {
    const res = failure("Invalid request");
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Invalid request",
    });
  });

  it("uses the status it is given", () => {
    expect(failure("Game not found", 404).status).toBe(404);
  });

  it("adds extra fields beside the error", async () => {
    const res = failure("Game cannot be started", 409, { problems: ["a"] });
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: "Game cannot be started",
      problems: ["a"],
    });
  });
});
