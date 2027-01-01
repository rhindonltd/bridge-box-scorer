import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/db/games", () => ({
  getDb: vi.fn(),
}));

vi.mock("@/db/games/tables/boards", () => ({
  boards: {
    boardNumber: "boardNumber",
    section: "section",
    roundNumber: "roundNumber",
    tableNumber: "tableNumber",
    ns: "ns",
    ew: "ew",
    confirmedResult: "confirmedResult",
    directorOverrideResult: "directorOverrideResult",
    status: "status",
  },
}));

vi.mock("@/db/games/queries/assignment-players", () => ({
  buildPerBoardPlayerLookup: vi.fn(),
}));
// The traveller reads the game's absences (withdrawn / late / empty late
// seats). These unit tests use a hand-rolled db, so report none; the absence
// behaviour is covered by traveller-service-absence.int.test.ts.
vi.mock("@/db/games/queries/absences", () => ({
  readAbsences: vi.fn(async () => new Map()),
}));

vi.mock("@/db/games/queries/find-teams", () => ({
  findTeams: vi.fn(async () => []),
}));
import { Db, getDb as getPairsDb } from "@/db/games";
import { buildPerBoardPlayerLookup } from "@/db/games/queries/assignment-players";
import type { Player } from "@/db/games/tables/players";
import type { PairPlayers } from "@/db/games/queries/assignment-players";
import {
  buildTeamTravellerMatches,
  getBoardInstances,
} from "./traveller-service";

/** A player row for the name-lookup map. */
const player = (id: number, firstName: string, lastName: string): Player => ({
  id,
  firstName,
  lastName,
  nationalId: null,
});

/**
 * Mock the per-board player lookup from a plain board-id -> pair map (ignoring
 * the board-number dimension, which only differs for a handover seat — covered
 * by the integration tests). An unknown board id resolves to null, mirroring
 * the real lookup.
 */
function mockLookupFromMap(byBoardId: Map<string, PairPlayers>): void {
  vi.mocked(buildPerBoardPlayerLookup).mockResolvedValue(
    (boardId: string) => byBoardId.get(boardId) ?? null,
  );
}

// NOTE: buildTeamTravellerMatches now reads the first-class `matches` table, so
// its coverage lives in traveller-service-teams.int.test.ts (a real materialised
// db) rather than against mocked board rows here.
describe("traveller-service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getBoardInstances (PAIRS)", () => {
    it("returns instances with participant names and current result", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([
              {
                roundNumber: 1,
                tableNumber: 1,
                boardNumber: 7,
                ns: "1NS",
                ew: "2EW",
                confirmedResult: "3NTN=",
                directorOverrideResult: null,
                status: "CONFIRMED",
              },
              {
                roundNumber: 2,
                tableNumber: 3,
                boardNumber: 7,
                ns: "3NS",
                ew: "1NS",
                confirmedResult: null,
                directorOverrideResult: null,
                status: "NOT_PLAYED",
              },
            ]),
          }),
        }),
      } as unknown as Db;
      vi.mocked(getPairsDb).mockReturnValue(mockDb as any);

      // Keyed by the board id (anchor) carried on ns/ew.
      mockLookupFromMap(
        new Map([
          [
            "1NS",
            {
              player1: player(1, "Alice", "Smith"),
              player2: player(2, "Bob", "Jones"),
            },
          ],
          [
            "2EW",
            {
              player1: player(3, "Carol", "Brown"),
              player2: player(4, "Dave", "Wilson"),
            },
          ],
          [
            "3NS",
            {
              player1: player(5, "Eve", "Green"),
              player2: player(6, "Frank", "White"),
            },
          ],
        ]),
      );

      const result = await getBoardInstances(mockDb, 7);

      expect(result).toHaveLength(2);
      expect(result[0].currentResult).toBe("3NTN=");
      expect(result[0].participants.type).toBe("PAIRS");
      if (result[0].participants.type === "PAIRS") {
        expect(result[0].participants.nsNames).toBe("Alice Smith & Bob Jones");
        expect(result[0].participants.ewNames).toBe(
          "Carol Brown & Dave Wilson",
        );
      }
      expect(result[1].currentResult).toBeNull();
      if (result[1].participants.type === "PAIRS") {
        expect(result[1].participants.nsNames).toBe("Eve Green & Frank White");
      }
    });

    it("uses director override when available", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([
              {
                roundNumber: 1,
                tableNumber: 1,
                boardNumber: 5,
                ns: "1NS",
                ew: "2EW",
                confirmedResult: "3NTN=",
                directorOverrideResult: "3NTN+1",
                status: "OVERRIDDEN",
              },
            ]),
          }),
        }),
      } as unknown as Db;
      vi.mocked(getPairsDb).mockReturnValue(mockDb as any);

      mockLookupFromMap(new Map());

      const result = await getBoardInstances(mockDb, 5);

      expect(result[0].currentResult).toBe("3NTN+1");
    });

    it("returns null names when pair not found in lookup", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([
              {
                roundNumber: 1,
                tableNumber: 1,
                boardNumber: 1,
                ns: "99NS",
                ew: "88EW",
                confirmedResult: null,
                directorOverrideResult: null,
                status: "NOT_PLAYED",
              },
            ]),
          }),
        }),
      } as unknown as Db;
      vi.mocked(getPairsDb).mockReturnValue(mockDb as any);

      mockLookupFromMap(new Map());

      const result = await getBoardInstances(mockDb, 1);

      expect(result[0].participants.type).toBe("PAIRS");
      if (result[0].participants.type === "PAIRS") {
        expect(result[0].participants.nsNames).toBeNull();
        expect(result[0].participants.ewNames).toBeNull();
      }
    });

    it("returns null status when board status is null (line 38)", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([
              {
                roundNumber: 1,
                tableNumber: 1,
                boardNumber: 1,
                ns: "1NS",
                ew: "2EW",
                confirmedResult: null,
                directorOverrideResult: null,
                status: null,
              },
            ]),
          }),
        }),
      } as unknown as Db;
      vi.mocked(getPairsDb).mockReturnValue(mockDb as any);

      mockLookupFromMap(
        new Map([
          [
            "1NS",
            {
              player1: player(1, "Alice", "Smith"),
              player2: player(2, "Bob", "Jones"),
            },
          ],
          [
            "2EW",
            {
              player1: player(3, "Carol", "Brown"),
              player2: player(4, "Dave", "Wilson"),
            },
          ],
        ]),
      );

      const result = await getBoardInstances(mockDb, 1);

      expect(result[0].currentResult).toBeNull();
      expect(result[0].status).toBeNull();
    });

    it("excludes SIT_OUT (bye) and HALF_AVERAGE (half-match compensation) rows", async () => {
      // Board 3 as seen on a "2 half matches" round: a real anchor-vs-opponent
      // line, a bye row, and a compensation row (phantom opponent). Only the
      // real line belongs on the traveller.
      const mockDb = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([
              {
                roundNumber: 2,
                tableNumber: 1,
                boardNumber: 3,
                ns: "1NS",
                ew: "2NS",
                confirmedResult: "3NTN=",
                directorOverrideResult: null,
                status: "CONFIRMED",
              },
              {
                roundNumber: 2,
                tableNumber: 7,
                boardNumber: 3,
                ns: "2EW",
                ew: "PHANTOM",
                confirmedResult: null,
                directorOverrideResult: null,
                status: "HALF_AVERAGE",
              },
              {
                roundNumber: 2,
                tableNumber: 8,
                boardNumber: 3,
                ns: "3NS",
                ew: "PHANTOM",
                confirmedResult: null,
                directorOverrideResult: null,
                status: "SIT_OUT",
              },
            ]),
          }),
        }),
      } as unknown as Db;
      vi.mocked(getPairsDb).mockReturnValue(mockDb as any);
      mockLookupFromMap(new Map());

      const result = await getBoardInstances(mockDb, 3);

      // Only the real played line survives; the phantom rows are filtered out.
      expect(result).toHaveLength(1);
      expect(result[0].status).toBe("CONFIRMED");
      if (result[0].participants.type === "PAIRS") {
        expect(result[0].participants.ew).not.toBe("PHANTOM");
      }
    });
  });
});

describe("buildTeamTravellerMatches seat swaps", () => {
  const tr = (ns: string, ew: string, swapped: boolean) => ({
    section: "A",
    roundNumber: 1,
    tableNumber: Number(ns.slice(1, 2)),
    boardNumber: 1,
    ns,
    ew,
    confirmedResult: "3NTN=",
    directorOverrideResult: null,
    status: "CONFIRMED",
    matchId: 1,
    seatsSwapped: swapped,
  });

  it("negates the score of a table marked played the wrong way round", async () => {
    const rows = [tr("A1NS", "A2EW", true), tr("A2NS", "A1EW", false)];
    const matchRows = [
      { id: 1, kind: "TEAMS", home: "A1NS", opponent: "A2NS" },
    ];
    const results = [rows, matchRows];
    const db = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(async () => results.shift()),
        })),
      })),
    };
    const out = await buildTeamTravellerMatches(db as any, 1);
    expect(out).toHaveLength(1);
    // Home credited -score, opponent +score: the home margin is negative.
    expect(out[0].margin).not.toBeNull();
    expect(out[0].margin as number).toBeLessThan(0);
  });

  it("leaves the margin null when a room has no numeric score", async () => {
    const rows = [
      { ...tr("A1NS", "A2EW", false), confirmedResult: "NP" },
      tr("A2NS", "A1EW", false),
    ];
    const matchRows = [
      { id: 1, kind: "TEAMS", home: "A1NS", opponent: "A2NS" },
    ];
    const results = [rows, matchRows];
    const db = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(async () => results.shift()),
        })),
      })),
    };
    const out = await buildTeamTravellerMatches(db as any, 1);
    expect(out[0].margin).toBeNull();
  });
});
