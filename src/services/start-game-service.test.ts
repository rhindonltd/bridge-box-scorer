import { describe, it, expect, vi, beforeEach } from "vitest";

// ---- mocks for the movements DB layer used by rehydration ----

vi.mock("@/modules/movement-catalog/storage/db/queries/get-movement", () => ({
  getPairMovement: vi.fn(),
}));

vi.mock(
  "@/modules/movement-catalog/storage/db/queries/get-movement-spec",
  () => ({
    getPairMovementSpecById: vi.fn(),
  }),
);

vi.mock("@/modules/movement-catalog/storage/db/queries/get-movements", () => ({
  getTeamMovementRooms: vi.fn(),
}));

import { getPairMovement } from "@/modules/movement-catalog/storage/db/queries/get-movement";
import { getTeamMovementRooms } from "@/modules/movement-catalog/storage/db/queries/get-movements";
import { getPairMovementSpecById } from "@/modules/movement-catalog/storage/db/queries/get-movement-spec";
import { resolveSectionStart } from "./start-game-service";
import { PairSeat } from "@/model/participants";

function seatsForTables(tables: number, section = "A"): PairSeat[] {
  const seats: PairSeat[] = [];
  for (let t = 1; t <= tables; t++) {
    seats.push(`${section}${t}NS`, `${section}${t}EW`);
  }
  return seats;
}

function isSitOut(round: { sitOut?: boolean }): boolean {
  return round.sitOut === true;
}

describe("resolveSectionStart", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns NO_MOVEMENT_SELECTED when nothing is selected", async () => {
    const result = await resolveSectionStart("A", null, ["A1NS", "A1EW"], "g1");
    expect(result.validation.canStart).toBe(false);
    expect(result.movement).toBeNull();
    expect(result.validation.problems.map((p) => p.code)).toContain(
      "NO_MOVEMENT_SELECTED",
    );
  });

  it("resolves a fully-seated Mitchell without a sit-out", async () => {
    const result = await resolveSectionStart(
      "A",
      {
        source: "MITCHELL",
        mitchell: { tables: 5, rounds: 5, boardsPerRound: 3 },
      },
      seatsForTables(5),
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.validation.sitOutSeat).toBeNull();
    expect(result.movement).not.toBeNull();
    const anySitOut = result.movement!.some((t) => t.rounds.some(isSitOut));
    expect(anySitOut).toBe(false);
  });

  it("resolves a one-short Mitchell with a sit-out applied", async () => {
    const seated = seatsForTables(5).filter((s) => s !== "A3EW");

    const result = await resolveSectionStart(
      "A",
      {
        source: "MITCHELL",
        mitchell: { tables: 5, rounds: 5, boardsPerRound: 3 },
      },
      seated,
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.validation.sitOutSeat).toBe("A3EW");
    // Exactly one sit-out per round => 5 flagged rounds total.
    const sitOutTotal = result
      .movement!.flatMap((t) => t.rounds)
      .filter(isSitOut).length;
    expect(sitOutTotal).toBe(5);
  });

  it("resolves a non-A section with a sit-out qualified to that section", async () => {
    const seated = seatsForTables(5, "B").filter((s) => s !== "B3EW");

    const result = await resolveSectionStart(
      "B",
      {
        source: "MITCHELL",
        mitchell: { tables: 5, rounds: 5, boardsPerRound: 3 },
      },
      seated,
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.validation.sitOutSeat).toBe("B3EW");
  });

  it("rejects a Mitchell that is two pairs short", async () => {
    const seated = seatsForTables(5).filter(
      (s) => s !== "A4NS" && s !== "A4EW" && s !== "A5NS",
    );

    const result = await resolveSectionStart(
      "A",
      {
        source: "MITCHELL",
        mitchell: { tables: 5, rounds: 5, boardsPerRound: 3 },
      },
      seated,
      "g1",
    );

    expect(result.validation.canStart).toBe(false);
    expect(result.movement).toBeNull();
    expect(result.validation.problems.map((p) => p.code)).toContain(
      "MULTIPLE_EMPTY_POSITIONS",
    );
  });

  it("resolves a database spec with no missing pair (introduces a phantom)", async () => {
    vi.mocked(getPairMovement).mockResolvedValue([
      {
        id: 1,
        movementId: 0,
        tableNumber: 1,
        rounds: [
          { id: 0, tableId: 1, roundNumber: 1, ns: "1", ew: "4", boardSet: 1 },
          { id: 0, tableId: 1, roundNumber: 2, ns: "1", ew: "6", boardSet: 2 },
          { id: 0, tableId: 1, roundNumber: 3, ns: "1", ew: "5", boardSet: 3 },
        ],
      },
      {
        id: 2,
        movementId: 0,
        tableNumber: 2,
        rounds: [
          { id: 0, tableId: 2, roundNumber: 1, ns: "2", ew: "5", boardSet: 1 },
          { id: 0, tableId: 2, roundNumber: 2, ns: "2", ew: "4", boardSet: 2 },
          { id: 0, tableId: 2, roundNumber: 3, ns: "2", ew: "6", boardSet: 3 },
        ],
      },
      {
        id: 3,
        movementId: 0,
        tableNumber: 3,
        rounds: [
          { id: 0, tableId: 3, roundNumber: 1, ns: "3", ew: "6", boardSet: 1 },
          { id: 0, tableId: 3, roundNumber: 2, ns: "3", ew: "5", boardSet: 2 },
          { id: 0, tableId: 3, roundNumber: 3, ns: "3", ew: "4", boardSet: 3 },
        ],
      },
    ] as any);
    vi.mocked(getPairMovementSpecById).mockResolvedValue({
      id: 10,
      missingPair: null,
    } as any);

    const seated = seatsForTables(3).filter((s) => s !== "A3EW");

    const result = await resolveSectionStart(
      "A",
      { source: "SPEC", specId: 10, boardsPerRound: 2 },
      seated,
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.validation.sitOutSeat).toBe("A3EW");
    for (let r = 0; r < 3; r++) {
      const sitOuts = result.movement!.filter((t) =>
        isSitOut(t.rounds[r]),
      ).length;
      expect(sitOuts).toBe(1);
    }
  });

  it("resolves a database spec WITH a built-in missing pair (aligns the phantom)", async () => {
    // Same 3-table movement, but pair 6 (round-1 EW at table 3) is the built-in
    // phantom. deriveExpectedSeats drops A3EW, so seating everyone else makes it
    // startable with A3EW as the sit-out — driving alignSpecMissingPair.
    vi.mocked(getPairMovement).mockResolvedValue([
      {
        id: 1,
        movementId: 0,
        tableNumber: 1,
        rounds: [
          { id: 0, tableId: 1, roundNumber: 1, ns: "1", ew: "4", boardSet: 1 },
          { id: 0, tableId: 1, roundNumber: 2, ns: "1", ew: "6", boardSet: 2 },
          { id: 0, tableId: 1, roundNumber: 3, ns: "1", ew: "5", boardSet: 3 },
        ],
      },
      {
        id: 2,
        movementId: 0,
        tableNumber: 2,
        rounds: [
          { id: 0, tableId: 2, roundNumber: 1, ns: "2", ew: "5", boardSet: 1 },
          { id: 0, tableId: 2, roundNumber: 2, ns: "2", ew: "4", boardSet: 2 },
          { id: 0, tableId: 2, roundNumber: 3, ns: "2", ew: "6", boardSet: 3 },
        ],
      },
      {
        id: 3,
        movementId: 0,
        tableNumber: 3,
        rounds: [
          { id: 0, tableId: 3, roundNumber: 1, ns: "3", ew: "6", boardSet: 1 },
          { id: 0, tableId: 3, roundNumber: 2, ns: "3", ew: "5", boardSet: 2 },
          { id: 0, tableId: 3, roundNumber: 3, ns: "3", ew: "4", boardSet: 3 },
        ],
      },
    ] as any);
    vi.mocked(getPairMovementSpecById).mockResolvedValue({
      id: 11,
      missingPair: 6,
    } as any);

    // A3EW is the built-in phantom (excluded from expected seats). Leave one
    // real expected seat empty (A1EW) so validation yields exactly one missing
    // seat -> a sit-out -> alignSpecMissingPair runs to align the phantom.
    const seated = seatsForTables(3).filter(
      (s) => s !== "A3EW" && s !== "A1EW",
    );

    const result = await resolveSectionStart(
      "A",
      { source: "SPEC", specId: 11, boardsPerRound: 2 },
      seated,
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.validation.sitOutSeat).toBe("A1EW");
    expect(result.movement).not.toBeNull();
    // The phantom (pair 6) sits out exactly one round at each involved table.
    const sitOutTotal = result
      .movement!.flatMap((t) => t.rounds)
      .filter(isSitOut).length;
    expect(sitOutTotal).toBeGreaterThan(0);
  });

  it("throws when a sit-out is required for a non-Standard Mitchell variant", async () => {
    // A Skip Mitchell is not Standard, so isStandardMitchell is false. Seating
    // it one pair short forces validation to yield a sitOutSeat, which routes
    // into applySitOut and hits the guard throw.
    const seated = seatsForTables(6).filter((s) => s !== "A3EW");

    await expect(
      resolveSectionStart(
        "A",
        {
          source: "MITCHELL",
          mitchell: { tables: 6, rounds: 5, boardsPerRound: 3, skip: true },
        },
        seated,
        "g1",
      ),
    ).rejects.toThrow(
      "Sit-out handling is only supported for Standard Mitchell movements.",
    );
  });

  it("applies a Swiss round-1 bye when the empty seat is an NS seat (bye pair is the EW pair)", async () => {
    // 2-table Swiss with A2NS empty => 3 pairs => a bye. The empty seat is NS,
    // so the bye pair is the one sitting the OTHER direction (EW) at that table:
    // home seat A2EW, which is Swiss pair 4 (EW pairs are tables+1..2·tables).
    const seated = seatsForTables(2).filter((s) => s !== "A2NS");

    const result = await resolveSectionStart(
      "A",
      { source: "SWISS", swiss: { tables: 2, rounds: 5, boardsPerRound: 3 } },
      seated,
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.validation.sitOutSeat).toBe("A2NS");

    const sitOutTable = result.movement!.find((t) => isSitOut(t.rounds[0]))!;
    expect(sitOutTable.tableNumber).toBe(2);
    expect(sitOutTable.rounds[0].ns).toBe("4");
    expect(sitOutTable.rounds[0].ew).toBe("PHANTOM");
    // The bye pair's seat still carries its own stable id.
    expect(result.anchors).toContainEqual({ seat: "A2EW", anchorId: "A4" });
  });

  it("materializes a round-1 half-match group for an odd HALF_MATCHES field", async () => {
    // 2-table odd field (3 pairs) with a round-1 half-match plan. The field is
    // large enough to form a three-pair group, so round 1 materializes the
    // group (two halves at the anchor's table + two HALF_AVERAGE blocks) rather
    // than a bye.
    const seated = seatsForTables(2).filter((s) => s !== "A2NS");

    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS",
        swiss: {
          tables: 2,
          rounds: 3,
          boardsPerRound: 4,
          oddHandling: "HALF_MATCHES",
          oddRoundPlan: ["HALF_MATCHES", "BYE", "HALF_MATCHES"],
        },
      },
      seated,
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.validation.problems).toHaveLength(0);

    // No bye row (it's a half-match, not a sit-out).
    const rounds = result.movement!.flatMap((t) => t.rounds);
    expect(rounds.some((r) => r.sitOut)).toBe(false);
    // Two HALF_AVERAGE compensation blocks (one per non-anchor's missed half).
    const halfAverage = rounds.filter((r) => r.halfAverage);
    expect(halfAverage).toHaveLength(2);
    // The anchor's table hosts two half entries (both halves, two opponents).
    const anchorTable = result.movement!.find((t) => t.rounds.length === 2);
    expect(anchorTable).toBeDefined();
    const [firstHalf, secondHalf] = anchorTable!.rounds;
    const inFirst = [firstHalf.ns, firstHalf.ew];
    const inSecond = [secondHalf.ns, secondHalf.ew];
    // Exactly one pair (the anchor) plays both halves; its opponent changes.
    const anchors = inFirst.filter((p) => inSecond.includes(p));
    expect(anchors).toHaveLength(1);
    const opponents = [...inFirst, ...inSecond].filter((p) => p !== anchors[0]);
    expect(new Set(opponents).size).toBe(2);
  });

  it("blocks an odd Swiss Pairs HALF_MATCHES field too small to form a group (< 2 tables)", async () => {
    // A 1-table odd field is a single pair — too few to form a three-pair group
    // for a round-1 half-match.
    const seated: PairSeat[] = ["A1NS"]; // one pair, EW empty

    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS",
        swiss: {
          tables: 1,
          rounds: 2,
          boardsPerRound: 4,
          oddHandling: "HALF_MATCHES",
          oddRoundPlan: ["HALF_MATCHES", "BYE"],
        },
      },
      seated,
      "g1",
    );

    expect(result.validation.canStart).toBe(false);
    expect(result.validation.problems.map((p) => p.code)).toContain(
      "HALF_MATCH_FIELD_TOO_SMALL",
    );
    expect(result.movement).toBeNull();
  });

  it("starts an odd Swiss Pairs HALF_MATCHES with a round-1 BYE plan as an ordinary bye", async () => {
    // Round 1 is a BYE in the plan, so round 1 materializes as a normal bye even
    // though the event uses half-matches on other rounds.
    const seated = seatsForTables(2).filter((s) => s !== "A2NS");

    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS",
        swiss: {
          tables: 2,
          rounds: 3,
          boardsPerRound: 4,
          oddHandling: "HALF_MATCHES",
          oddRoundPlan: ["BYE", "HALF_MATCHES", "HALF_MATCHES"],
        },
      },
      seated,
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    const sitOutTable = result.movement!.find((t) => isSitOut(t.rounds[0]))!;
    expect(sitOutTable.rounds[0].ns).toBe("4");
    expect(sitOutTable.rounds[0].ew).toBe("PHANTOM");
  });

  it("blocks a Swiss Pairs start that is two pairs short", async () => {
    const seated = seatsForTables(3).filter(
      (s) => s !== "A2NS" && s !== "A3NS",
    );
    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS",
        swiss: { tables: 3, rounds: 3, boardsPerRound: 4 },
      },
      seated,
      "g1",
    );
    expect(result.validation.canStart).toBe(false);
    expect(result.movement).toBeNull();
  });
  it("treats a HALF_MATCHES event with no plan entry for round 1 as a bye", async () => {
    // Bypasses the schema (which requires a full plan) to exercise the
    // defensive default: a missing round-1 entry reads as BYE.
    const seated = seatsForTables(2).filter((s) => s !== "A2NS");
    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS",
        swiss: {
          tables: 2,
          rounds: 3,
          boardsPerRound: 4,
          oddHandling: "HALF_MATCHES",
        },
      },
      seated,
      "g1",
    );
    expect(result.validation.canStart).toBe(true);
    expect(result.movement!.some((t) => t.rounds.some(isSitOut))).toBe(true);
  });
  it("seats a stationary pair at its home seat in a round-1 half-match", async () => {
    const seated = seatsForTables(2).filter((s) => s !== "A2NS");
    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS",
        swiss: {
          tables: 2,
          rounds: 3,
          boardsPerRound: 4,
          stationaryPairs: [1],
          oddHandling: "HALF_MATCHES",
          oddRoundPlan: ["HALF_MATCHES", "BYE", "HALF_MATCHES"],
        },
      },
      seated,
      "g1",
    );
    expect(result.validation.canStart).toBe(true);
    // The stationary pair (1, home table 1 NS) anchors the group at table 1.
    const anchorTable = result.movement!.find((t) => t.rounds.length === 2)!;
    expect(anchorTable.tableNumber).toBe(1);
  });
  it("ignores the half-match plan for an even Swiss Pairs field (no sit-out)", async () => {
    // An even field never engages odd handling; it starts fully seated.
    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS",
        swiss: {
          tables: 2,
          rounds: 3,
          boardsPerRound: 4,
          oddHandling: "HALF_MATCHES",
          oddRoundPlan: ["HALF_MATCHES", "BYE", "HALF_MATCHES"],
        },
      },
      seatsForTables(2),
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.validation.sitOutSeat).toBeNull();
    const anySitOut = result.movement!.some((t) => t.rounds.some(isSitOut));
    expect(anySitOut).toBe(false);
  });

  it("resolves a fully-seated Swiss Teams and materializes round 1 as two tables per match", async () => {
    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS_TEAMS",
        swissTeams: { teams: 4, rounds: 5, boardsPerRound: 6 },
      },
      seatsForTables(4),
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.movement).not.toBeNull();

    // Four teams => two matches => four tables, each with round 1 only.
    expect(
      result.movement!.map((t) => t.tableNumber).sort((a, b) => a - b),
    ).toEqual([1, 2, 3, 4]);
    for (const table of result.movement!) {
      expect(table.rounds).toHaveLength(1);
      expect(table.rounds[0].roundNumber).toBe(1);
      // Round 1 plays boards 1..6.
      expect(table.rounds[0].boardStart).toBe(1);
      expect(table.rounds[0].boardEnd).toBe(6);
      // Each table hosts a home NS pair and an away EW pair from another table.
      expect(table.rounds[0].ns).toMatch(/NS$/);
      expect(table.rounds[0].ew).toMatch(/EW$/);
    }
  });

  it("starts an odd Swiss Teams (BYE) with the bottom table sitting out round 1", async () => {
    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS_TEAMS",
        swissTeams: {
          teams: 3,
          rounds: 5,
          boardsPerRound: 6,
          oddHandling: "BYE",
        },
      },
      seatsForTables(3),
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.movement).not.toBeNull();

    // The bottom table (team 3) sits out round 1: its round is flagged sitOut
    // with a phantom opponent; the other two teams form one match (two tables).
    const byeTable = result.movement!.find((t) => t.tableNumber === 3);
    expect(byeTable!.rounds[0].sitOut).toBe(true);
    expect(byeTable!.rounds[0].ns).toBe("3NS");
    expect(byeTable!.rounds[0].ew).toBe("PHANTOM");

    const playingTables = result
      .movement!.filter((t) => t.tableNumber !== 3)
      .flatMap((t) => t.rounds.map((r) => r.sitOut ?? false));
    expect(playingTables.every((s) => s === false)).toBe(true);
  });

  it("defaults an odd Swiss Teams with no oddHandling to a bye (starts)", async () => {
    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS_TEAMS",
        swissTeams: { teams: 3, rounds: 5, boardsPerRound: 6 },
      },
      seatsForTables(3),
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.movement).not.toBeNull();
  });

  it("starts an odd Swiss Teams (TRIPLE) with the bottom three in a three-way", async () => {
    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS_TEAMS",
        swissTeams: {
          teams: 5,
          rounds: 5,
          boardsPerRound: 6,
          oddHandling: "TRIPLE",
          // Round 1 is a SHORT triple; the rest of the plan is immaterial here
          // (resolveSwissTeamsStart only reads the round-1 entry).
          oddRoundPlan: ["SHORT", "SHORT", "SHORT", "SHORT", "SHORT"],
        },
      },
      seatsForTables(5),
      "g1",
    );

    expect(result.validation.canStart).toBe(true);
    expect(result.movement).not.toBeNull();

    // The bottom three tables (3,4,5) form the round-1 SHORT triple: a
    // round-robin of three head-to-head comparisons over three disjoint
    // half-sized board sets. 6 boards -> halfSize 3; A = 1..3, B = 4..6, and
    // C a fresh band above every normal round (5*6 = 30) -> 31..33.
    //   3 v 4 on A, 4 v 5 on B, 3 v 5 on C.
    const rowsFor = (table: number) =>
      result
        .movement!.filter((t) => t.tableNumber === table)
        .flatMap((t) =>
          t.rounds.map((r) => ({
            ns: r.ns,
            ew: r.ew,
            start: r.boardStart,
            end: r.boardEnd,
          })),
        );

    // Table 3 hosts 3·NS v 4 (A) and 3·NS v 5 (C).
    expect(rowsFor(3)).toEqual(
      expect.arrayContaining([
        { ns: "3NS", ew: "4EW", start: 1, end: 3 },
        { ns: "3NS", ew: "5EW", start: 31, end: 33 },
      ]),
    );
    // Table 4 hosts 4·NS v 3 (A) and 4·NS v 5 (B).
    expect(rowsFor(4)).toEqual(
      expect.arrayContaining([
        { ns: "4NS", ew: "3EW", start: 1, end: 3 },
        { ns: "4NS", ew: "5EW", start: 4, end: 6 },
      ]),
    );
    // Table 5 hosts 5·NS v 4 (B) and 5·NS v 3 (C).
    expect(rowsFor(5)).toEqual(
      expect.arrayContaining([
        { ns: "5NS", ew: "4EW", start: 4, end: 6 },
        { ns: "5NS", ew: "3EW", start: 31, end: 33 },
      ]),
    );

    // No bye/sit-out anywhere; the full field (tables 1..5) is present.
    expect(
      result.movement!.every((t) =>
        t.rounds.every((r) => (r.sitOut ?? false) === false),
      ),
    ).toBe(true);
    expect(
      [...new Set(result.movement!.map((t) => t.tableNumber))].sort(
        (a, b) => a - b,
      ),
    ).toEqual([1, 2, 3, 4, 5]);
  });

  it("blocks an odd Swiss Teams TRIPLE too small to form a three-way (< 3 teams)", async () => {
    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS_TEAMS",
        swissTeams: {
          teams: 1,
          rounds: 5,
          boardsPerRound: 6,
          oddHandling: "TRIPLE",
        },
      },
      seatsForTables(1),
      "g1",
    );

    expect(result.validation.canStart).toBe(false);
    expect(result.movement).toBeNull();
    expect(result.validation.problems.map((p) => p.code)).toContain(
      "ODD_TEAM_COUNT",
    );
  });

  it("blocks a Swiss Teams start when a table is one pair short (no half teams)", async () => {
    const seated = seatsForTables(4).filter((s) => s !== "A3EW");

    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS_TEAMS",
        swissTeams: { teams: 4, rounds: 5, boardsPerRound: 6 },
      },
      seated,
      "g1",
    );

    expect(result.validation.canStart).toBe(false);
    expect(result.movement).toBeNull();
    expect(result.validation.problems.map((p) => p.code)).toContain(
      "TEAMS_SIT_OUT_NOT_ALLOWED",
    );
  });

  it("draws round 1 deterministically for a given game+section", async () => {
    const spec = {
      source: "SWISS_TEAMS" as const,
      swissTeams: { teams: 6, rounds: 5, boardsPerRound: 6 },
    };
    const a = await resolveSectionStart("A", spec, seatsForTables(6), "g1");
    const b = await resolveSectionStart("A", spec, seatsForTables(6), "g1");
    expect(a.movement).toEqual(b.movement);
  });

  it("resolves a fully-seated American Whist and materializes ALL rounds", async () => {
    const teams = 5;
    const result = await resolveSectionStart(
      "A",
      {
        source: "AMERICAN_WHIST_TEAMS",
        americanWhistTeams: { teams, boardsPerRound: 4 },
      },
      seatsForTables(teams),
      "g1",
    );
    expect(result.validation.canStart).toBe(true);
    // Five teams => five physical tables, each carrying every round (unlike
    // Swiss Teams, which materializes only round 1 at start).
    expect(result.movement!.map((t) => t.tableNumber)).toEqual([1, 2, 3, 4, 5]);
    for (const table of result.movement!) {
      expect(table.rounds.map((r) => r.roundNumber)).toEqual([1, 2, 3, 4]);
      for (const round of table.rounds) {
        expect(round.ns).toBe(`${table.tableNumber}NS`);
        expect(round.match?.kind).toBe("TEAMS");
      }
    }
    expect(result.anchors).toEqual(teamsAnchors(teams));
  });

  it("resolves a fully-seated head-to-head, team 2 swapping for stanza 2", async () => {
    const result = await resolveSectionStart(
      "A",
      {
        source: "HEAD_TO_HEAD_TEAMS",
        headToHeadTeams: { boardsPerRound: 12 },
      },
      seatsForTables(2),
      "g1",
    );
    expect(result.validation.canStart).toBe(true);
    expect(result.movement![0].rounds[1]).toMatchObject({
      ns: "1NS",
      ew: "2NS",
      boardStart: 13,
      match: { kind: "TEAMS", key: "teams|1-2" },
    });
    expect(result.anchors).toEqual(teamsAnchors(2));
  });
  it("resolves a fully-seated Stagger, each table sharing with its partner", async () => {
    const result = await resolveSectionStart(
      "A",
      {
        source: "STAGGER_TEAMS",
        staggerTeams: { teams: 6, boardsPerRound: 4 },
      },
      seatsForTables(6),
      "g1",
    );
    expect(result.validation.canStart).toBe(true);
    expect(result.movement![3].rounds[0]).toMatchObject({
      ns: "4NS",
      ew: "6EW",
      boardStart: 1,
      sharesWith: 1,
      match: { kind: "TEAMS", key: "teams|4-6" },
    });
    expect(result.anchors).toEqual(teamsAnchors(6));
  });
  it("resolves a fully-seated Thurner, the satellite sharing table 1's boards", async () => {
    const result = await resolveSectionStart(
      "A",
      {
        source: "THURNER_TEAMS",
        thurnerTeams: { teams: 6, boardsPerRound: 3 },
      },
      seatsForTables(6),
      "g1",
    );
    expect(result.validation.canStart).toBe(true);
    expect(result.movement!.map((t) => t.rounds.length)).toEqual([
      5, 5, 5, 5, 5, 5,
    ]);
    expect(result.movement![5].rounds[0]).toMatchObject({
      ns: "6NS",
      ew: "1EW",
      boardStart: 1,
      sharesWith: 1,
      match: { kind: "TEAMS", key: "teams|1-6" },
    });
    expect(result.anchors).toEqual(teamsAnchors(6));
  });
  it("resolves a fully-seated Circulation, with each team's pairs on their own seats", async () => {
    const result = await resolveSectionStart(
      "A",
      { source: "CIRCULATION_TEAMS", circulationTeams: { boardsPerRound: 8 } },
      seatsForTables(4),
      "g1",
    );
    expect(result.validation.canStart).toBe(true);
    expect(result.movement!.map((t) => t.rounds.length)).toEqual([3, 3, 3, 3]);
    expect(result.movement![1].rounds[0]).toMatchObject({
      boardStart: 1,
      boardEnd: 8,
      firstBoard: 3,
      match: { kind: "TEAMS", key: "teams|1-2", roundNumber: 1 },
    });
    expect(result.anchors).toEqual(teamsAnchors(4));
  });
  it("blocks an American Whist start when a table is one pair short", async () => {
    const seated = seatsForTables(5).filter((s) => s !== "A3EW");
    const result = await resolveSectionStart(
      "A",
      {
        source: "AMERICAN_WHIST_TEAMS",
        americanWhistTeams: { teams: 5, boardsPerRound: 4 },
      },
      seated,
      "g1",
    );
    expect(result.validation.canStart).toBe(false);
    expect(result.movement).toBeNull();
    expect(result.validation.problems.map((p) => p.code)).toContain(
      "TEAMS_SIT_OUT_NOT_ALLOWED",
    );
  });
});

/** Each team's pairs keep their own seats' ids: "A{T}NS" and "A{T}EW". */
function teamsAnchors(teams: number) {
  return seatsForTables(teams).map((seat) => ({ seat, anchorId: seat }));
}

describe("teams seat anchors", () => {
  it("keeps a Swiss Teams team's away pair on its own seat's id", async () => {
    const result = await resolveSectionStart(
      "A",
      {
        source: "SWISS_TEAMS",
        swissTeams: { teams: 4, rounds: 3, boardsPerRound: 2 },
      },
      seatsForTables(4),
      "g1",
    );
    expect(result.anchors).toEqual(teamsAnchors(4));
  });

  it("keeps an American Whist team's away pair on its own seat's id", async () => {
    const result = await resolveSectionStart(
      "A",
      {
        source: "AMERICAN_WHIST_TEAMS",
        americanWhistTeams: { teams: 3, boardsPerRound: 2 },
      },
      seatsForTables(3),
      "g1",
    );
    expect(result.anchors).toEqual(teamsAnchors(3));
  });
});

describe("stored teams movements", () => {
  beforeEach(() => vi.clearAllMocks());

  // Three teams; a match's two rooms are in different rounds (team 1 hosts 2
  // in round 1 on set 1, team 2 hosts 1 in round 2 on set 1).
  const rooms = [
    [1, 1, "2", 1],
    [1, 2, "3", 2],
    [2, 1, "3", 3],
    [2, 2, "1", 1],
    [3, 1, "1", 2],
    [3, 2, "2", 3],
  ].map(([tableNumber, roundNumber, ew, boardSet]) => ({
    movementId: 5,
    tableNumber: tableNumber as number,
    roundNumber: roundNumber as number,
    ns: `${tableNumber}`,
    ew: ew as string,
    boardSet: boardSet as number,
  }));
  const selected = {
    source: "TEAMS_SPEC" as const,
    specId: 5,
    boardsPerRound: 2,
  };

  it("starts an odd field with the whole schedule and team anchors", async () => {
    vi.mocked(getTeamMovementRooms).mockResolvedValue(rooms);
    const result = await resolveSectionStart(
      "A",
      selected,
      seatsForTables(3),
      "g1",
    );
    expect(result.validation.canStart).toBe(true);
    expect(result.anchors).toEqual(teamsAnchors(3));
    const table1 = result.movement!.find((t) => t.tableNumber === 1)!;
    expect(table1.rounds.map((r) => [r.ns, r.ew, r.match?.key])).toEqual([
      ["1NS", "2EW", "teams|1-2"],
      ["1NS", "3EW", "teams|1-3"],
    ]);
    // The match is numbered by its board set, not the room's round.
    expect(table1.rounds.map((r) => r.match?.roundNumber)).toEqual([1, 2]);
  });

  it("refuses a table one pair short", async () => {
    vi.mocked(getTeamMovementRooms).mockResolvedValue(rooms);
    const result = await resolveSectionStart(
      "A",
      selected,
      seatsForTables(3).filter((s) => s !== "A2EW"),
      "g1",
    );
    expect(result.validation.canStart).toBe(false);
    expect(result.movement).toBeNull();
    expect(result.validation.problems.map((p) => p.code)).toContain(
      "TEAMS_SIT_OUT_NOT_ALLOWED",
    );
  });
});
