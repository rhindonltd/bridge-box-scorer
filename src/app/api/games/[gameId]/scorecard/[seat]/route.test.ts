import {
  apiRequest,
  confirmBoards,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { buildPairScorecard } from "@/services/results/scorecard-service";
import { requireGameDb } from "@/db/game";
import { GET } from "./route";

function get(
  gameId: string,
  seat: string,
  headers: Record<string, string> = {},
) {
  return GET(
    apiRequest(`/api/games/${gameId}/scorecard/${seat}`, { headers }),
    routeParams({ gameId, seat }),
  );
}

describe("GET /api/games/[gameId]/scorecard/[seat]", () => {
  it("gives a pair its own scorecard when it sends its own token", async () => {
    const { gameId, tokens } = await startTestGame();
    await confirmBoards(gameId);

    const res = await get(gameId, "A1NS", { "x-player-token": tokens.A1NS });

    expect(res.status).toBe(200);
    const { result } = await res.json();
    const expected = await buildPairScorecard(
      requireGameDb(gameId),
      gameId,
      "A1NS",
    );
    expect(result).toEqual(JSON.parse(JSON.stringify(expected)));
    expect(result.pairId).toBe("A1NS");
    expect(result.boards.length).toBeGreaterThan(0);
  });

  it("gives a pair that has played nothing yet an empty scorecard", async () => {
    const { gameId, tokens } = await startTestGame();

    const res = await get(gameId, "A2EW", { "x-player-token": tokens.A2EW });

    expect(res.status).toBe(200);
    expect((await res.json()).result.boards).toEqual([]);
  });

  describe("refuses anyone who does not hold the seat", () => {
    it("with no token", async () => {
      const { gameId } = await startTestGame();
      const res = await get(gameId, "A1NS");
      expect(res.status).toBe(401);
      expect((await res.json()).success).toBe(false);
    });

    it("with a wrong token", async () => {
      const { gameId } = await startTestGame();
      const res = await get(gameId, "A1NS", { "x-player-token": "nope" });
      expect(res.status).toBe(401);
    });

    it("with another pair's token, even the partner at the same table", async () => {
      const { gameId, tokens } = await startTestGame();
      for (const other of ["A1EW", "A2NS"]) {
        const res = await get(gameId, "A1NS", {
          "x-player-token": tokens[other],
        });
        expect(res.status).toBe(401);
      }
    });

    it("with the director's token: a scorecard is the pair's own", async () => {
      const { gameId, directorToken } = await startTestGame();
      const res = await get(gameId, "A1NS", {
        "x-director-token": directorToken,
      });
      expect(res.status).toBe(401);
    });

    it("with a player token from a different game", async () => {
      const a = await startTestGame();
      const b = await startTestGame();
      const res = await get(a.gameId, "A1NS", {
        "x-player-token": b.tokens.A1NS,
      });
      expect(res.status).toBe(401);
    });

    it("for a seat nobody holds, without saying whether it exists", async () => {
      const { gameId, tokens } = await startTestGame();
      const res = await get(gameId, "A9NS", { "x-player-token": tokens.A1NS });
      expect(res.status).toBe(401);
    });
  });

  it("answers 404 for a game that does not exist", async () => {
    const res = await get("0".repeat(32), "A1NS", { "x-player-token": "t" });
    expect(res.status).toBe(404);
  });

  it("answers 404 when the game is a teams game: there is no scorecard", async () => {
    const { createTestGame, seatPair } =
      await import("@/db/test/route-fixture");
    const { gameId } = await createTestGame({ gameType: "TEAMS" });
    const { token } = await seatPair(gameId, "A1NS");

    const res = await get(gameId, "A1NS", { "x-player-token": token });

    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("Scorecard not found");
  });

  describe("ETag", () => {
    it("answers 304 while the scorecard is unchanged, and the new one once a result lands", async () => {
      const { gameId, tokens } = await startTestGame();
      await confirmBoards(gameId, { count: 2 });
      const headers = { "x-player-token": tokens.A1NS };

      const first = await get(gameId, "A1NS", headers);
      const etag = first.headers.get("etag")!;
      expect(
        (await get(gameId, "A1NS", { ...headers, "if-none-match": etag }))
          .status,
      ).toBe(304);

      await confirmBoards(gameId);
      const changed = await get(gameId, "A1NS", {
        ...headers,
        "if-none-match": etag,
      });
      expect(changed.status).toBe(200);
      expect(changed.headers.get("etag")).not.toBe(etag);
    });

    it("gives each seat's scorecard its own ETag", async () => {
      const { gameId, tokens } = await startTestGame();
      await confirmBoards(gameId);
      const ns = await get(gameId, "A1NS", { "x-player-token": tokens.A1NS });
      const ew = await get(gameId, "A1EW", {
        "x-player-token": tokens.A1EW,
        "if-none-match": ns.headers.get("etag")!,
      });
      expect(ew.status).toBe(200);
      expect(ew.headers.get("etag")).not.toBe(ns.headers.get("etag"));
    });

    it("refuses a caller without the seat's token even if its ETag is right", async () => {
      // A 304 would confirm what the pair's scorecard holds.
      const { gameId, tokens } = await startTestGame();
      await confirmBoards(gameId);
      const etag = (
        await get(gameId, "A1NS", { "x-player-token": tokens.A1NS })
      ).headers.get("etag")!;

      const res = await get(gameId, "A1NS", {
        "x-player-token": tokens.A2NS,
        "if-none-match": etag,
      });
      expect(res.status).toBe(401);
      expect(res.headers.get("etag")).toBeNull();
    });
  });
});
