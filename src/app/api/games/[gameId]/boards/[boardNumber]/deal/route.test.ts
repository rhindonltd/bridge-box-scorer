import {
  apiRequest,
  routeParams,
  startTestGame,
} from "@/db/test/route-fixture";
import { describe, it, expect } from "vitest";
import { asc, or, eq } from "drizzle-orm";
import { requireGameDb } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import { confirmBoardResult } from "@/db/games/actions/set-board-result";
import { upsertDeals } from "@/db/games/actions/set-deal";
import type { Card, Deal, Rank } from "@/model/common";
import type { BoardOutcome } from "@/model/score";
import { GET } from "./route";

const RANKS: Rank[] = "AKQJT98765432".split("") as Rank[];
/** A valid 52-card deal: North all spades, East hearts, South diamonds, West clubs. */
function dealt(): Deal {
  const hand = (suit: string) => RANKS.map((r): Card => `${suit}${r}` as Card);
  return { N: hand("S"), E: hand("H"), S: hand("D"), W: hand("C") };
}

function get(
  gameId: string,
  boardNumber: number | string,
  {
    headers = {},
    seat,
  }: { headers?: Record<string, string>; seat?: string } = {},
) {
  const query = seat ? `?seat=${seat}` : "";
  return GET(
    apiRequest(`/api/games/${gameId}/boards/${boardNumber}/deal${query}`, {
      headers,
    }),
    routeParams({ gameId, boardNumber: String(boardNumber) }),
  );
}

/**
 * A started game where hands have been entered for every board and one result
 * confirmed: A1NS against A1EW on its first board. Returns that board, A1NS's
 * second board (not yet played) and the tokens.
 */
async function gameWithHands() {
  const game = await startTestGame();
  const db = requireGameDb(game.gameId);
  const mine = await db
    .select()
    .from(boards)
    .where(or(eq(boards.ns, "A1NS"), eq(boards.ew, "A1NS")))
    .orderBy(asc(boards.roundNumber), asc(boards.boardNumber));
  const [played, notYet] = mine;
  const numbers = [
    ...new Set((await db.select().from(boards)).map((b) => b.boardNumber)),
  ];
  await upsertDeals(
    db,
    numbers.map((boardNumber) => ({ boardNumber, deal: dealt() })),
  );
  await confirmBoardResult(db, played, "3NTN=" as BoardOutcome);
  return { ...game, db, played, notYet, numbers };
}

describe("GET /api/games/[gameId]/boards/[boardNumber]/deal", () => {
  describe("the director", () => {
    it("sees the hands of a board that has been played", async () => {
      const { gameId, directorToken, played } = await gameWithHands();
      const res = await get(gameId, played.boardNumber, {
        headers: { "x-director-token": directorToken },
      });
      expect(res.status).toBe(200);
      expect((await res.json()).result.deal).toEqual(dealt());
    });

    it("sees the hands of a board nobody has played", async () => {
      const { gameId, directorToken, notYet } = await gameWithHands();
      const res = await get(gameId, notYet.boardNumber, {
        headers: { "x-director-token": directorToken },
      });
      expect(res.status).toBe(200);
      expect((await res.json()).result.deal).toEqual(dealt());
    });

    it("is told null, not an error, when no hands were entered", async () => {
      const { gameId, directorToken } = await startTestGame();
      const res = await get(gameId, 1, {
        headers: { "x-director-token": directorToken },
      });
      expect(res.status).toBe(200);
      expect((await res.json()).result).toEqual({ deal: null });
    });
  });

  describe("a seated pair", () => {
    it("sees the hands of a board its pair has played", async () => {
      const { gameId, tokens, played } = await gameWithHands();
      const res = await get(gameId, played.boardNumber, {
        headers: { "x-player-token": tokens.A1NS },
        seat: "A1NS",
      });
      expect(res.status).toBe(200);
      expect((await res.json()).result.deal).toEqual(dealt());
    });

    it("sees them for the opponents at the table too", async () => {
      const { gameId, tokens, played } = await gameWithHands();
      const res = await get(gameId, played.boardNumber, {
        headers: { "x-player-token": tokens.A1EW },
        seat: "A1EW",
      });
      expect(res.status).toBe(200);
    });

    it("is refused the hands of a board it is still to play, and no hand is sent", async () => {
      const { gameId, tokens, notYet } = await gameWithHands();
      const res = await get(gameId, notYet.boardNumber, {
        headers: { "x-player-token": tokens.A1NS },
        seat: "A1NS",
      });
      expect(res.status).toBe(403);
      const body = await res.text();
      expect(JSON.parse(body).success).toBe(false);
      // Not one card of the deal is in the answer.
      expect(body).not.toMatch(/"[SHDC][AKQJT98765432]"/);
      expect(body).not.toContain('"deal"');
    });

    it("is refused a board that others have played but it has not", async () => {
      const { gameId, tokens, played } = await gameWithHands();
      // A2NS plays this board in another round; nothing is recorded for it yet.
      const res = await get(gameId, played.boardNumber, {
        headers: { "x-player-token": tokens.A3NS },
        seat: "A3NS",
      });
      expect(res.status).toBe(403);
    });

    it("sees a board once it has played it, and not before", async () => {
      const { gameId, tokens, db, notYet } = await gameWithHands();
      const ask = () =>
        get(gameId, notYet.boardNumber, {
          headers: { "x-player-token": tokens.A1NS },
          seat: "A1NS",
        });

      expect((await ask()).status).toBe(403);
      await confirmBoardResult(db, notYet, "4SN+1" as BoardOutcome);
      const res = await ask();
      expect(res.status).toBe(200);
      expect((await res.json()).result.deal).toEqual(dealt());
    });

    it("is told null when it may see the board and no hands were entered", async () => {
      const game = await startTestGame();
      const db = requireGameDb(game.gameId);
      const [row] = await db
        .select()
        .from(boards)
        .where(eq(boards.ns, "A1NS"))
        .orderBy(asc(boards.roundNumber));
      await confirmBoardResult(db, row, "3NTN=" as BoardOutcome);

      const res = await get(game.gameId, row.boardNumber, {
        headers: { "x-player-token": game.tokens.A1NS },
        seat: "A1NS",
      });

      expect(res.status).toBe(200);
      expect((await res.json()).result).toEqual({ deal: null });
    });

    it("is treated as the director when it also sends a director token", async () => {
      const { gameId, tokens, directorToken, notYet } = await gameWithHands();
      const res = await get(gameId, notYet.boardNumber, {
        headers: {
          "x-player-token": tokens.A1NS,
          "x-director-token": directorToken,
        },
        seat: "A1NS",
      });
      expect(res.status).toBe(200);
    });
  });

  describe("refuses everyone else with 401, and sends no hand", () => {
    it.each([
      ["with no credential", () => ({})],
      [
        "with a token and no seat",
        (t: Tokens) => ({ headers: { "x-player-token": t.tokens.A1NS } }),
      ],
      [
        "with another pair's token for the seat",
        (t: Tokens) => ({
          headers: { "x-player-token": t.tokens.A1EW },
          seat: "A1NS",
        }),
      ],
      [
        "with a token that is nobody's",
        () => ({ headers: { "x-player-token": "nope" }, seat: "A1NS" }),
      ],
      [
        "with a seat nobody holds",
        (t: Tokens) => ({
          headers: { "x-player-token": t.tokens.A1NS },
          seat: "A9NS",
        }),
      ],
    ])("%s", async (_, options) => {
      const game = await gameWithHands();
      const res = await get(
        game.gameId,
        game.played.boardNumber,
        options(game),
      );
      expect(res.status).toBe(401);
      expect(await res.text()).not.toContain('"N"');
    });

    it("with another game's director token", async () => {
      const a = await gameWithHands();
      const b = await startTestGame();
      const res = await get(a.gameId, a.played.boardNumber, {
        headers: { "x-director-token": b.directorToken },
      });
      expect(res.status).toBe(401);
    });

    it("with a player token from another game", async () => {
      const a = await gameWithHands();
      const b = await startTestGame();
      const res = await get(a.gameId, a.played.boardNumber, {
        headers: { "x-player-token": b.tokens.A1NS },
        seat: "A1NS",
      });
      expect(res.status).toBe(401);
    });
  });

  it("answers 400 for a board number that is not a positive whole number", async () => {
    const { gameId, directorToken } = await startTestGame();
    for (const bad of ["0", "abc", "-1", "2.5"]) {
      const res = await get(gameId, bad, {
        headers: { "x-director-token": directorToken },
      });
      expect(res.status).toBe(400);
    }
  });

  it("answers 404 for a game that does not exist", async () => {
    const res = await get("0".repeat(32), 1);
    expect(res.status).toBe(404);
  });

  describe("ETag", () => {
    it("answers 304 while the hands are unchanged, and the new hands once they change", async () => {
      const { gameId, directorToken, db, played } = await gameWithHands();
      const headers = { "x-director-token": directorToken };
      const etag = (
        await get(gameId, played.boardNumber, { headers })
      ).headers.get("etag")!;

      expect(
        (
          await get(gameId, played.boardNumber, {
            headers: { ...headers, "if-none-match": etag },
          })
        ).status,
      ).toBe(304);

      const rotated = dealt();
      await upsertDeals(db, [
        {
          boardNumber: played.boardNumber,
          deal: { N: rotated.E, E: rotated.S, S: rotated.W, W: rotated.N },
        },
      ]);
      const changed = await get(gameId, played.boardNumber, {
        headers: { ...headers, "if-none-match": etag },
      });
      expect(changed.status).toBe(200);
      expect((await changed.json()).result.deal.N).toEqual(rotated.E);
    });

    it("refuses a pair that has not played the board even if its ETag is right", async () => {
      // A 304 would tell the pair the hands are the ones it already holds.
      const { gameId, directorToken, tokens, notYet } = await gameWithHands();
      const etag = (
        await get(gameId, notYet.boardNumber, {
          headers: { "x-director-token": directorToken },
        })
      ).headers.get("etag")!;

      const res = await get(gameId, notYet.boardNumber, {
        headers: { "x-player-token": tokens.A1NS, "if-none-match": etag },
        seat: "A1NS",
      });
      expect(res.status).toBe(403);
    });
  });
});

type Tokens = { tokens: Record<string, string> };
