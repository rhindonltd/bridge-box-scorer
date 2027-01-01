import { test, expect } from "@playwright/test";

/**
 * Game API E2E Tests
 *
 * Tests the game-specific API endpoints (boards, movement, schedule, etc.)
 * Most require an existing game, so we test error handling for non-existent
 * games.
 *
 * The results reads (leaderboard, traveller, scorecard, round results, hands)
 * are covered by their route tests and by results-cache.spec.ts.
 */

test.describe("Game API Endpoints", () => {
  test("GET /api/games/nonexistent/boards returns 404", async ({ request }) => {
    const response = await request.get("/api/games/nonexistent/boards");
    expect(response.status()).toBe(404);
    const body = await response.json();
    expect(body.success).toBe(false);
    expect(body.error).toContain("Game not found");
  });

  test("GET /api/games/nonexistent/movement returns 404", async ({
    request,
  }) => {
    const response = await request.get("/api/games/nonexistent/movement");
    expect(response.status()).toBe(404);
    const body = await response.json();
    expect(body.success).toBe(false);
  });

  test("GET /api/games/nonexistent/play-state/1NS returns 404", async ({
    request,
  }) => {
    const response = await request.get("/api/games/nonexistent/play-state/1NS");
    expect(response.status()).toBe(404);
    const body = await response.json();
    expect(body.success).toBe(false);
  });
});
