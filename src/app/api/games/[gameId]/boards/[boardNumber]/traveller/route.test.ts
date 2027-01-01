import {
  apiRequest,
  confirmBoards,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { buildTravellerPayload } from "@/socket/handlers/results/traveller-payload";
import { requireGameDb } from "@/db/games";
import { withoutNationalIds } from "@/lib/privacy/strip-national-ids";
import { GET } from "./route";

function get(
  gameId: string,
  boardNumber: string,
  {
    headers = {},
    query = "",
  }: { headers?: Record<string, string>; query?: string } = {},
) {
  return GET(
    apiRequest(`/api/games/${gameId}/boards/${boardNumber}/traveller${query}`, {
      headers,
    }),
    routeParams({ gameId, boardNumber }),
  );
}

describe("GET /api/games/[gameId]/boards/[boardNumber]/traveller", () => {
  it("gives the game's director the traveller", async () => {
    const { gameId, directorToken } = await startTestGame();
    await confirmBoards(gameId);

    const res = await get(gameId, "1", {
      headers: { "x-director-token": directorToken },
    });

    expect(res.status).toBe(200);
    const { result } = await res.json();
    const expected = await buildTravellerPayload(requireGameDb(gameId), 1);
    expect(result).toEqual(
      JSON.parse(JSON.stringify(withoutNationalIds(expected))),
    );
    expect(result.instances.length).toBeGreaterThan(0);
    expect(result.instances[0].currentResult).toBe("3NTN=");
    // Hands come only from the deal route, which decides who may see them.
    expect(result).not.toHaveProperty("deal");
  });

  it("gives a seated pair the traveller when it names its seat", async () => {
    const { gameId, tokens } = await startTestGame();
    await confirmBoards(gameId);

    const res = await get(gameId, "1", {
      headers: { "x-player-token": tokens.A2NS },
      query: "?seat=A2NS",
    });

    expect(res.status).toBe(200);
    expect((await res.json()).result.instances.length).toBeGreaterThan(0);
  });

  describe("refuses everyone else", () => {
    it("with no credential", async () => {
      const { gameId } = await startTestGame();
      const res = await get(gameId, "1");
      expect(res.status).toBe(401);
    });

    it("with a player token that names no seat", async () => {
      const { gameId, tokens } = await startTestGame();
      const res = await get(gameId, "1", {
        headers: { "x-player-token": tokens.A1NS },
      });
      expect(res.status).toBe(401);
    });

    it("with a token for a different seat than the one named", async () => {
      const { gameId, tokens } = await startTestGame();
      const res = await get(gameId, "1", {
        headers: { "x-player-token": tokens.A1EW },
        query: "?seat=A1NS",
      });
      expect(res.status).toBe(401);
    });

    it("with another game's director token", async () => {
      const a = await startTestGame();
      const b = await startTestGame();
      const res = await get(a.gameId, "1", {
        headers: { "x-director-token": b.directorToken },
      });
      expect(res.status).toBe(401);
    });
  });

  it("answers 400 for a board number that is not a positive whole number", async () => {
    const { gameId, directorToken } = await startTestGame();
    for (const bad of ["0", "abc", "-2", "1.5"]) {
      const res = await get(gameId, bad, {
        headers: { "x-director-token": directorToken },
      });
      expect(res.status).toBe(400);
    }
  });

  it("answers a board nobody has played with no instances, not an error", async () => {
    const { gameId, directorToken } = await startTestGame();
    const res = await get(gameId, "999", {
      headers: { "x-director-token": directorToken },
    });
    expect(res.status).toBe(200);
    expect((await res.json()).result.instances).toEqual([]);
  });

  it("answers 404 for a game that does not exist", async () => {
    const res = await get("0".repeat(32), "1");
    expect(res.status).toBe(404);
  });

  describe("ETag", () => {
    it("answers 304 while the board is unchanged, and the new lines once it changes", async () => {
      const { gameId, directorToken } = await startTestGame();
      const headers = { "x-director-token": directorToken };
      const etag = (await get(gameId, "1", { headers })).headers.get("etag")!;

      expect(
        (
          await get(gameId, "1", {
            headers: { ...headers, "if-none-match": etag },
          })
        ).status,
      ).toBe(304);

      await confirmBoards(gameId);
      const changed = await get(gameId, "1", {
        headers: { ...headers, "if-none-match": etag },
      });
      expect(changed.status).toBe(200);
      expect((await changed.json()).result.instances[0].currentResult).toBe(
        "3NTN=",
      );
    });

    it("gives each board its own ETag", async () => {
      const { gameId, directorToken } = await startTestGame();
      await confirmBoards(gameId);
      const headers = { "x-director-token": directorToken };
      const one = (await get(gameId, "1", { headers })).headers.get("etag")!;
      const two = await get(gameId, "2", {
        headers: { ...headers, "if-none-match": one },
      });
      expect(two.status).toBe(200);
    });

    it("refuses an unknown caller even if its ETag is right", async () => {
      const { gameId, directorToken } = await startTestGame();
      const etag = (
        await get(gameId, "1", {
          headers: { "x-director-token": directorToken },
        })
      ).headers.get("etag")!;
      expect(
        (await get(gameId, "1", { headers: { "if-none-match": etag } })).status,
      ).toBe(401);
    });
  });
});
