/**
 * What the start plans for each kind of event, before anything is written:
 * which sections may start, and the round layout each one would write (Swiss
 * round 1, byes, the American Whist schedule, expected-late seats). The reads
 * and the board write are stand-ins, so each case picks its field directly.
 * What the start actually writes is in `start-game-service.int.test.ts`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
// ---- stand-ins for the DB reads and the board write ----

vi.mock("@/db/game", () => ({
  getDb: vi.fn(),
}));

vi.mock("@/db/game/tables/boards", () => ({
  boards: { boardNumber: "board_number" },
}));

vi.mock("@/db/game/queries/find-pairs", () => ({
  findPairs: vi.fn(),
}));

vi.mock("@/db/game/queries/find-sections", () => ({
  findSections: vi.fn(),
}));

vi.mock("@/db/game/queries/get-section-movement", () => ({
  getSectionMovement: vi.fn(),
}));

vi.mock("@/db/game/queries/expected-late-seats", () => ({
  // No expected-late seats by default; the §2.4.7 tests below override this.
  readExpectedLateSeats: vi.fn(async () => new Set<string>()),
}));

vi.mock("@/services/setup/materialize-movement", async (importActual) => {
  // Mock only the DB write (materializeSections); keep the rest real so the
  // resolver produces its real materializable movement, which the tests below
  // assert on.
  const actual =
    await importActual<
      typeof import("@/services/setup/materialize-movement")
    >();
  return {
    ...actual,
    materializeSections: vi.fn(async () => {}),
  };
});

import { getDb } from "@/db/game";
import { findPairs } from "@/db/game/queries/find-pairs";
import { findSections } from "@/db/game/queries/find-sections";
import { getSectionMovement } from "@/db/game/queries/get-section-movement";
import { readExpectedLateSeats } from "@/db/game/queries/expected-late-seats";
import {
  buildSectionRows,
  materializeSections,
} from "@/services/setup/materialize-movement";
import { checkStart, startGame } from "./start-game-service";
import { PairSeat } from "@/model/participants";

function seatedPairs(
  tables: number,
  section: string,
  exclude: PairSeat[] = [],
) {
  const pairs: { initialSeat: PairSeat }[] = [];
  for (let t = 1; t <= tables; t++) {
    for (const dir of ["NS", "EW"] as const) {
      const seat = `${section}${t}${dir}` as PairSeat;
      if (!exclude.includes(seat)) {
        pairs.push({ initialSeat: seat });
      }
    }
  }
  return pairs;
}

function section(letter: string, tables: number) {
  return {
    section: letter,
    label: letter,
    tables,
    selectedMovement: null,
    ordinal: 0,
  };
}

const mitchell = (tables: number) => ({
  source: "MITCHELL" as const,
  mitchell: { tables, rounds: tables, boardsPerRound: 3 },
});

const swiss = (tables: number, rounds = 5, boardsPerRound = 3) => ({
  source: "SWISS" as const,
  swiss: { tables, rounds, boardsPerRound },
});

const americanWhist = (teams: number, boardsPerRound = 3) => ({
  source: "AMERICAN_WHIST_TEAMS" as const,
  americanWhistTeams: { teams, boardsPerRound },
});

/** Mock a games Db whose boards table is empty (not yet started). */
function mockEmptyDb() {
  return {
    select: vi.fn(() => ({
      from: vi.fn(() => ({ limit: vi.fn(async () => []) })),
    })),
  };
}

/** Mock a games Db whose boards table already has rows (started). */
function mockStartedDb() {
  return {
    select: vi.fn(() => ({
      from: vi.fn(() => ({ limit: vi.fn(async () => [{ n: 1 }]) })),
    })),
  };
}

describe("checkStart (multi-section)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reports canStart false when a section has no movement", async () => {
    vi.mocked(findSections).mockResolvedValue([section("A", 5)] as any);
    vi.mocked(getSectionMovement).mockResolvedValue(null);
    vi.mocked(findPairs).mockResolvedValue(seatedPairs(5, "A") as any);

    const result = await checkStart("g1", {} as any);

    expect(result.canStart).toBe(false);
    expect(result.problems.map((p) => p.code)).toContain(
      "NO_MOVEMENT_SELECTED",
    );
  });

  it("resolves a section that has no seated pairs (empty seat list)", async () => {
    // Section A exists with a movement, but no pairs are seated anywhere, so
    // seatsBySection has no entry for A and the `?? []` fallback is taken.
    vi.mocked(findSections).mockResolvedValue([section("A", 5)] as any);
    vi.mocked(getSectionMovement).mockResolvedValue(mitchell(5));
    vi.mocked(findPairs).mockResolvedValue([] as any);

    const result = await checkStart("g1", {} as any);

    expect(result.canStart).toBe(false);
    // No pairs seated -> the section reports NO_PAIRS_SEATED.
    expect(result.problems.map((p) => p.code)).toContain("NO_PAIRS_SEATED");
  });

  it("reports canStart false with no sections", async () => {
    vi.mocked(findSections).mockResolvedValue([] as any);
    vi.mocked(findPairs).mockResolvedValue([] as any);

    const result = await checkStart("g1", {} as any);

    expect(result.canStart).toBe(false);
  });

  it("reports canStart true when all sections are valid", async () => {
    vi.mocked(findSections).mockResolvedValue([
      section("A", 5),
      section("B", 3),
    ] as any);
    vi.mocked(getSectionMovement).mockImplementation(
      async (_db: any, s: string) => (s === "A" ? mitchell(5) : mitchell(3)),
    );
    vi.mocked(findPairs).mockResolvedValue([
      ...seatedPairs(5, "A"),
      ...seatedPairs(3, "B"),
    ] as any);

    const result = await checkStart("g1", {} as any);

    expect(result.canStart).toBe(true);
  });

  it("blocks start and names the failing section when one section is short", async () => {
    vi.mocked(findSections).mockResolvedValue([
      section("A", 5),
      section("B", 3),
    ] as any);
    vi.mocked(getSectionMovement).mockImplementation(
      async (_db: any, s: string) => (s === "A" ? mitchell(5) : mitchell(3)),
    );
    // Section B is two pairs short.
    vi.mocked(findPairs).mockResolvedValue([
      ...seatedPairs(5, "A"),
      ...seatedPairs(3, "B", ["B2NS", "B3NS"]),
    ] as any);

    const result = await checkStart("g1", {} as any);

    expect(result.canStart).toBe(false);
    // Problems are tagged with the section they belong to (Section B is short).
    expect(result.problems.some((p) => p.section === "B")).toBe(true);
  });
});

describe("startGame (multi-section)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("materializes every section once when all are valid", async () => {
    vi.mocked(getDb).mockReturnValue(mockEmptyDb() as any);
    vi.mocked(findSections).mockResolvedValue([
      section("A", 5),
      section("B", 3),
    ] as any);
    vi.mocked(getSectionMovement).mockImplementation(
      async (_db: any, s: string) => (s === "A" ? mitchell(5) : mitchell(3)),
    );
    vi.mocked(findPairs).mockResolvedValue([
      ...seatedPairs(5, "A"),
      ...seatedPairs(3, "B"),
    ] as any);

    const result = await startGame("g1");

    expect(result.canStart).toBe(true);
    expect(materializeSections).toHaveBeenCalledTimes(1);
    const [, sections] = vi.mocked(materializeSections).mock.calls[0];
    expect(sections.map((s) => s.section).sort()).toEqual(["A", "B"]);
  });

  it("does not materialize when one section is invalid", async () => {
    vi.mocked(getDb).mockReturnValue(mockEmptyDb() as any);
    vi.mocked(findSections).mockResolvedValue([
      section("A", 5),
      section("B", 3),
    ] as any);
    vi.mocked(getSectionMovement).mockImplementation(
      async (_db: any, s: string) => (s === "A" ? mitchell(5) : mitchell(3)),
    );
    vi.mocked(findPairs).mockResolvedValue([
      ...seatedPairs(5, "A"),
      ...seatedPairs(3, "B", ["B2NS", "B3NS"]),
    ] as any);

    const result = await startGame("g1");

    expect(result.canStart).toBe(false);
    expect(materializeSections).not.toHaveBeenCalled();
  });

  it("throws when the game db does not exist", async () => {
    vi.mocked(getDb).mockReturnValue(undefined as any);

    await expect(startGame("missing-game")).rejects.toThrow(
      "Game db does not exist",
    );
    expect(materializeSections).not.toHaveBeenCalled();
  });

  it("does not materialize when the game was already started", async () => {
    vi.mocked(getDb).mockReturnValue(mockStartedDb() as any);
    vi.mocked(findSections).mockResolvedValue([section("A", 5)] as any);
    vi.mocked(getSectionMovement).mockResolvedValue(mitchell(5));
    vi.mocked(findPairs).mockResolvedValue(seatedPairs(5, "A") as any);

    const result = await startGame("g1");

    expect(result.canStart).toBe(false);
    expect(result.problems.map((p) => p.code)).toEqual(["ALREADY_STARTED"]);
    expect(materializeSections).not.toHaveBeenCalled();
  });
});

describe("startGame (Swiss)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("materializes only round 1 as a positional layout", async () => {
    vi.mocked(getDb).mockReturnValue(mockEmptyDb() as any);
    // 2 Swiss tables => 4 pairs seated positionally (A1NS/A1EW/A2NS/A2EW).
    vi.mocked(findSections).mockResolvedValue([section("A", 2)] as any);
    vi.mocked(getSectionMovement).mockResolvedValue(swiss(2, 5, 3));
    vi.mocked(findPairs).mockResolvedValue(seatedPairs(2, "A") as any);

    const result = await startGame("g1");

    expect(result.canStart).toBe(true);
    expect(materializeSections).toHaveBeenCalledTimes(1);

    const [, sections] = vi.mocked(materializeSections).mock.calls[0];
    const movement = sections[0].movement;

    // Only round 1 is materialized (no later rounds), across both tables.
    expect(movement).toHaveLength(2);
    for (const table of movement) {
      expect(table.rounds).toHaveLength(1);
      expect(table.rounds[0].roundNumber).toBe(1);
      // Round 1 boards are 1..boardsPerRound.
      expect(table.rounds[0].boardStart).toBe(1);
      expect(table.rounds[0].boardEnd).toBe(3);
    }

    // Positional pairing: table T seats its own NS/EW pairs under their stable
    // Swiss numbers — NS pairs 1..tables, EW pairs tables+1..2·tables — the
    // same ids every later round uses (section-qualified later).
    const t1 = movement.find((m) => m.tableNumber === 1)!.rounds[0];
    expect(t1.ns).toBe("1");
    expect(t1.ew).toBe("3");
    // Each table is a /20 Swiss match, like the drawn rounds.
    expect(t1.match).toMatchObject({ kind: "PAIRS", home: "1", opponent: "3" });

    // Every seat is stamped with its pair's stable id, so a pair's boards are
    // found under one id all event.
    expect(sections[0].anchors).toEqual([
      { seat: "A1NS", anchorId: "A1" },
      { seat: "A1EW", anchorId: "A3" },
      { seat: "A2NS", anchorId: "A2" },
      { seat: "A2EW", anchorId: "A4" },
    ]);
  });

  it("applies a round-1 bye when the field is odd", async () => {
    vi.mocked(getDb).mockReturnValue(mockEmptyDb() as any);
    // 2 tables but one seat empty (A2EW) => 3 pairs => a bye.
    vi.mocked(findSections).mockResolvedValue([section("A", 2)] as any);
    vi.mocked(getSectionMovement).mockResolvedValue(swiss(2, 5, 3));
    vi.mocked(findPairs).mockResolvedValue(
      seatedPairs(2, "A", ["A2EW"]) as any,
    );

    const result = await startGame("g1");

    expect(result.canStart).toBe(true);

    const [, sections] = vi.mocked(materializeSections).mock.calls[0];
    const movement = sections[0].movement;

    // The table with the empty EW seat becomes a sit-out; its occupied pair
    // (the NS pair at that table, pair 2) byes with a phantom opponent, at its
    // own table, recorded as a BYE match.
    const sitOutTable = movement.find((m) => m.rounds[0].sitOut)!;
    expect(sitOutTable.tableNumber).toBe(2);
    expect(sitOutTable.rounds[0].ns).toBe("2");
    expect(sitOutTable.rounds[0].ew).toBe("PHANTOM");
    expect(sitOutTable.rounds[0].match).toMatchObject({
      kind: "BYE",
      home: "2",
      opponent: null,
    });
  });
});

describe("startGame (American Whist teams)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("materializes the WHOLE fixed schedule (every round) up front", async () => {
    vi.mocked(getDb).mockReturnValue(mockEmptyDb() as any);
    // 5 teams => 5 tables fully seated (both pairs at each table).
    const teams = 5;
    vi.mocked(findSections).mockResolvedValue([section("A", teams)] as any);
    vi.mocked(getSectionMovement).mockResolvedValue(americanWhist(teams, 4));
    vi.mocked(findPairs).mockResolvedValue(seatedPairs(teams, "A") as any);

    const result = await startGame("g1");

    expect(result.canStart).toBe(true);
    expect(materializeSections).toHaveBeenCalledTimes(1);

    const [, sections] = vi.mocked(materializeSections).mock.calls[0];
    const movement = sections[0].movement;

    // Every team's home table is present, each carrying ALL rounds (unlike
    // Swiss Teams, which materializes only round 1 at start).
    expect(movement.map((m) => m.tableNumber)).toEqual([1, 2, 3, 4, 5]);
    for (const table of movement) {
      expect(table.rounds.map((r) => r.roundNumber)).toEqual([1, 2, 3, 4]);
    }
    // Each team's pairs keep their own seats' ids.
    expect(sections[0].anchors).toEqual(
      seatedPairs(teams, "A").map((p: { initialSeat: string }) => ({
        seat: p.initialSeat,
        anchorId: p.initialSeat,
      })),
    );
  });
});

describe("startGame (§2.4.7 expected-late seats)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(readExpectedLateSeats).mockResolvedValue(new Set<string>());
  });

  it("starts a short field when the empty seats are marked expected-late", async () => {
    vi.mocked(getDb).mockReturnValue(mockEmptyDb() as any);
    vi.mocked(findSections).mockResolvedValue([section("A", 5)] as any);
    vi.mocked(getSectionMovement).mockResolvedValue(mitchell(5));
    // TWO pairs missing — normally MULTIPLE_EMPTY_POSITIONS...
    vi.mocked(findPairs).mockResolvedValue(
      seatedPairs(5, "A", ["A3EW", "A5EW"]) as any,
    );
    // ...but both are marked expected-late, so the game starts.
    vi.mocked(readExpectedLateSeats).mockResolvedValue(
      new Set(["A3EW", "A5EW"]),
    );

    const result = await startGame("g1");

    expect(result.canStart).toBe(true);
    expect(materializeSections).toHaveBeenCalledTimes(1);
  });

  it("materialises a marked-late seat as a PLAYABLE real seat, not a sit-out", async () => {
    vi.mocked(getDb).mockReturnValue(mockEmptyDb() as any);
    vi.mocked(findSections).mockResolvedValue([section("A", 5)] as any);
    vi.mocked(getSectionMovement).mockResolvedValue(mitchell(5));
    vi.mocked(findPairs).mockResolvedValue(
      seatedPairs(5, "A", ["A3EW"]) as any,
    );
    vi.mocked(readExpectedLateSeats).mockResolvedValue(new Set(["A3EW"]));

    await startGame("g1");

    const [, sections] = vi.mocked(materializeSections).mock.calls[0];
    const movement = sections[0].movement;
    // No round anywhere is flagged a sit-out: the late seat is a normal,
    // playable position in the layout — distinct from the phantom/SIT_OUT a
    // genuine one-pair-short section would produce.
    const anySitOut = movement.some((table) =>
      table.rounds.some((r) => r.sitOut),
    );
    expect(anySitOut).toBe(false);
  });

  it.each([
    ["an American Whist teams game", 5, americanWhist(5)],
    [
      "a Swiss Teams game",
      4,
      {
        source: "SWISS_TEAMS" as const,
        swissTeams: { teams: 4, rounds: 5, boardsPerRound: 6 },
      },
    ],
  ])(
    "starts %s with a seat marked expected-late, keeping that seat playable",
    async (_label, tables, movement) => {
      vi.mocked(getDb).mockReturnValue(mockEmptyDb() as any);
      vi.mocked(findSections).mockResolvedValue([section("A", tables)] as any);
      vi.mocked(getSectionMovement).mockResolvedValue(movement);
      // One pair short: A3EW is empty and marked late.
      vi.mocked(findPairs).mockResolvedValue(
        seatedPairs(tables, "A", ["A3EW"]) as any,
      );
      vi.mocked(readExpectedLateSeats).mockResolvedValue(new Set(["A3EW"]));

      const result = await startGame("g1");

      expect(result.canStart).toBe(true);
      expect(materializeSections).toHaveBeenCalledTimes(1);
      const [, sections] = vi.mocked(materializeSections).mock.calls[0];
      const movementPlan = sections[0].movement;
      // Teams never sit out: the late seat is a real seat waiting for its
      // pair, and it appears in the schedule.
      expect(movementPlan.some((t) => t.rounds.some((r) => r.sitOut))).toBe(
        false,
      );
      expect(
        movementPlan.some((t) =>
          t.rounds.some((r) => r.ns === "3EW" || r.ew === "3EW"),
        ),
      ).toBe(true);
    },
  );

  it("sits the empty seat's pair out of an arrow-switch Mitchell", async () => {
    // Arrow switching numbers the pairs 1..5 (NS) and 6..10 (EW), so the
    // sit-out must be found by who sits at the empty seat, not by its name.
    vi.mocked(getDb).mockReturnValue(mockEmptyDb() as any);
    vi.mocked(findSections).mockResolvedValue([section("A", 5)] as any);
    vi.mocked(getSectionMovement).mockResolvedValue({
      source: "MITCHELL" as const,
      mitchell: {
        tables: 5,
        rounds: 5,
        boardsPerRound: 3,
        arrowSwitchRounds: 2,
      },
    });
    vi.mocked(findPairs).mockResolvedValue(
      seatedPairs(5, "A", ["A3EW"]) as any,
    );

    const result = await startGame("g1");

    expect(result.canStart).toBe(true);
    const [, sections] = vi.mocked(materializeSections).mock.calls[0];
    const movement = sections[0].movement;
    const sitOuts = movement.flatMap((table) =>
      table.rounds.filter((r) => r.sitOut),
    );
    // Pair 8 (at 3EW in round 1) meets each table once, NS or EW.
    expect(sitOuts).toHaveLength(5);
    for (const r of sitOuts) expect([r.ns, r.ew]).toContain("8");
    // The board writer maps each seat to its round-1 pair id; the empty seat
    // maps to the phantom (pair 8), whose boards are all sit-outs.
    const { anchors, boardRows } = buildSectionRows("A", movement);
    expect(anchors).toContainEqual({ seat: "A3EW", anchorId: "A8" });
    expect(anchors).toContainEqual({ seat: "A4EW", anchorId: "A9" });
    const sitOutRows = boardRows.filter((b) => b.status === "SIT_OUT");
    expect(sitOutRows.length).toBeGreaterThan(0);
    for (const b of sitOutRows) expect([b.ns, b.ew]).toContain("A8");
    // After the switch (rounds 4 and 5) pair 8 sits NS.
    expect(
      sitOutRows.filter((b) => b.roundNumber >= 4).every((b) => b.ns === "A8"),
    ).toBe(true);
  });

  it("still blocks when a second gap is left UNMARKED", async () => {
    vi.mocked(getDb).mockReturnValue(mockEmptyDb() as any);
    vi.mocked(findSections).mockResolvedValue([section("A", 5)] as any);
    vi.mocked(getSectionMovement).mockResolvedValue(mitchell(5));
    // A3EW + A5EW missing; only A3EW marked late → A5EW is a second gap... but
    // one UNMARKED gap is a legal single sit-out. Leave THREE missing instead.
    vi.mocked(findPairs).mockResolvedValue(
      seatedPairs(5, "A", ["A2EW", "A4EW", "A5EW"]) as any,
    );
    vi.mocked(readExpectedLateSeats).mockResolvedValue(new Set(["A2EW"]));

    const result = await startGame("g1");

    expect(result.canStart).toBe(false);
    expect(result.problems.map((p) => p.code)).toContain(
      "MULTIPLE_EMPTY_POSITIONS",
    );
    expect(materializeSections).not.toHaveBeenCalled();
  });
});
