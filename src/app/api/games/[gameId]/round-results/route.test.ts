import {
  apiRequest,
  confirmBoards,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { getBoardInstances } from "@/services/results/traveller-service";
import { requireGameDb } from "@/db/game";
import { withoutNationalIds } from "@/lib/privacy/strip-national-ids";
import { GET } from "./route";

function get(
  gameId: string,
  {
    headers = {},
    query = "",
  }: { headers?: Record<string, string>; query?: string } = {},
) {
  return GET(
    apiRequest(`/api/games/${gameId}/round-results${query}`, { headers }),
    routeParams({ gameId }),
  );
}

describe("GET /api/games/[gameId]/round-results", () => {
  it("gives the director each listed board's lines, in the order asked", async () => {
    const { gameId, directorToken } = await startTestGame();
    await confirmBoards(gameId);

    const res = await get(gameId, {
      headers: { "x-director-token": directorToken },
      query: "?boards=2,1",
    });

    expect(res.status).toBe(200);
    const { result } = await res.json();
    expect(
      result.boards.map((b: { boardNumber: number }) => b.boardNumber),
    ).toEqual([2, 1]);
    const db = requireGameDb(gameId);
    for (const board of result.boards) {
      expect(board.instances).toEqual(
        JSON.parse(
          JSON.stringify(
            withoutNationalIds(await getBoardInstances(db, board.boardNumber)),
          ),
        ),
      );
      expect(board.instances.length).toBeGreaterThan(0);
    }
  });

  it("gives a seated pair the lines when it names its seat", async () => {
    const { gameId, tokens } = await startTestGame();
    const res = await get(gameId, {
      headers: { "x-player-token": tokens.A3EW },
      query: "?seat=A3EW&boards=1",
    });
    expect(res.status).toBe(200);
  });

  describe("refuses everyone else, before looking at the request", () => {
    it.each([
      ["with no credential", {}, "?boards=1"],
      ["with a token and no seat", { "x-player-token": "x" }, "?boards=1"],
      ["with a wrong token", { "x-player-token": "x" }, "?seat=A1NS&boards=1"],
      // Refused even though the request is also malformed.
      ["with no credential and no boards", {}, ""],
    ])("%s", async (_, headers, query) => {
      const { gameId } = await startTestGame();
      const res = await get(gameId, { headers, query });
      expect(res.status).toBe(401);
    });
  });

  describe("answers 400 for a malformed list of boards", () => {
    it.each([
      ["no boards parameter", ""],
      ["an empty list", "?boards="],
      ["a board that is not a number", "?boards=1,x"],
      ["a board that is not positive", "?boards=0"],
      ["a fractional board", "?boards=1.5"],
      [
        "more than 64 boards",
        `?boards=${Array.from({ length: 65 }, (_, i) => i + 1).join(",")}`,
      ],
    ])("%s", async (_, query) => {
      const { gameId, directorToken } = await startTestGame();
      const res = await get(gameId, {
        headers: { "x-director-token": directorToken },
        query,
      });
      expect(res.status).toBe(400);
    });
  });

  it("answers 404 for a game that does not exist", async () => {
    const res = await get("0".repeat(32), { query: "?boards=1" });
    expect(res.status).toBe(404);
  });

  describe("ETag", () => {
    it("answers 304 for the same boards unchanged, and 200 for other boards or once they change", async () => {
      const { gameId, directorToken } = await startTestGame();
      const headers = { "x-director-token": directorToken };
      const etag = (
        await get(gameId, { headers, query: "?boards=1,2" })
      ).headers.get("etag")!;
      const ask = (query: string) =>
        get(gameId, { headers: { ...headers, "if-none-match": etag }, query });

      expect((await ask("?boards=1,2")).status).toBe(304);
      // Another set (or the same set in another order) is another body.
      expect((await ask("?boards=2,1")).status).toBe(200);
      expect((await ask("?boards=1")).status).toBe(200);

      await confirmBoards(gameId);
      expect((await ask("?boards=1,2")).status).toBe(200);
    });
  });
});
