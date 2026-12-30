// @vitest-environment node
/**
 * What each fixed teams movement tells the players, from a game started
 * through the real start route and read back through the real play-state
 * route (real SQLite, nothing mocked): where each pair sits, which boards it
 * plays and in what order, which tables share boards, and when the teams score
 * up. Plus one score-up of a library movement whose match rooms play in
 * different rounds.
 *
 * These were Playwright journeys driving up to a dozen browsers; the screens
 * only render these fields (see RoundInfo, ScoreBreakPage and their stories).
 * One movement stays a journey end to end: the head-to-head in
 * tests/journeys/teams-library.journey.ts.
 */
import {
  apiRequest,
  createTestGame,
  loadMovementCatalog,
  routeParams,
  seatPair,
} from "@/db/test/route-fixture";
import { beforeAll, describe, expect, it } from "vitest";
import type { SelectedMovement } from "@/model/selected-movement";
import type { BoardOutcome } from "@/model/score";

beforeAll(loadMovementCatalog);

/** A started Teams game on `tables` tables, every seat taken. */
async function startTeamsGame(
  tables: number,
  movement: SelectedMovement,
): Promise<string> {
  const { gameId, directorToken } = await createTestGame({
    gameType: "TEAMS",
    scoringType: "IMP_VP",
    tables,
  });
  const { setSectionMovement } =
    await import("@/db/games/actions/set-section-movement");
  await setSectionMovement(gameId, "A", movement);
  for (let table = 1; table <= tables; table++) {
    await seatPair(gameId, `A${table}NS`);
    await seatPair(gameId, `A${table}EW`);
  }
  const { POST } = await import("@/app/api/games/[gameId]/start/route");
  const res = await POST(
    apiRequest(`/api/games/${gameId}/start`, {
      method: "POST",
      headers: { "x-director-token": directorToken },
    }),
    routeParams({ gameId }),
  );
  expect(res.status).toBe(200);
  return gameId;
}

interface Round {
  roundNumber: number;
  tableNumber: number | null;
  side?: "NS" | "EW";
  boards: number[];
  sharesWithTable?: number;
  scoreBreakAfter?: boolean;
}

/** The seat's rounds, as its device reads them. */
async function roundsOf(gameId: string, seat: string): Promise<Round[]> {
  const { GET } =
    await import("@/app/api/games/[gameId]/play-state/[seat]/route");
  const res = await GET(
    apiRequest(`/api/games/${gameId}/play-state/${seat}`),
    routeParams({ gameId, seat }),
  );
  expect(res.status).toBe(200);
  const body = (await res.json()) as { result: { rounds: Round[] } };
  return body.result.rounds;
}

/** Where and what a round is, without the per-board details. */
const placeOf = ({ tableNumber, side, boards }: Round) => ({
  tableNumber,
  side,
  boards,
});

describe("American Whist (three teams, six boards a round)", () => {
  it("sends each away pair down two tables, onto that table's board set", async () => {
    const gameId = await startTeamsGame(3, {
      source: "AMERICAN_WHIST_TEAMS",
      americanWhistTeams: { teams: 3, boardsPerRound: 6 },
    });
    // In round 1 team 1's away pair plays at table 2, on board set 2.
    const [round1] = await roundsOf(gameId, "A1EW");
    expect(placeOf(round1)).toEqual({
      tableNumber: 2,
      side: "EW",
      boards: [7, 8, 9, 10, 11, 12],
    });
    // Its opponents there are team 2's home pair.
    const [home] = await roundsOf(gameId, "A2NS");
    expect(home.boards).toEqual([7, 8, 9, 10, 11, 12]);
  });
});

describe("Circulation (four teams, four boards a round)", () => {
  it("starts each table on its own board and passes the boards on", async () => {
    const gameId = await startTeamsGame(4, {
      source: "CIRCULATION_TEAMS",
      circulationTeams: { boardsPerRound: 4 },
    });
    const [home] = await roundsOf(gameId, "A2NS");
    expect(home.boards).toEqual([2, 3, 4, 1]);
  });

  it("scores up after every round, then sends the away pair to its next match", async () => {
    const gameId = await startTeamsGame(4, {
      source: "CIRCULATION_TEAMS",
      circulationTeams: { boardsPerRound: 4 },
    });
    const away = await roundsOf(gameId, "A1EW");
    // Round 1 is team 1 v team 2, at team 2's table; the round is the whole
    // match, so the teams score up after it.
    expect(away[0].tableNumber).toBe(2);
    expect(away[0].scoreBreakAfter).toBe(true);
    // Round 2 is at team 3's table.
    expect(away[1].tableNumber).toBe(3);
  });
});

describe("Thurner (six teams, three boards a round)", () => {
  it("has the satellite table share its boards, and tells both tables", async () => {
    const gameId = await startTeamsGame(6, {
      source: "THURNER_TEAMS",
      thurnerTeams: { teams: 6, boardsPerRound: 3 },
    });
    const [table1] = await roundsOf(gameId, "A1NS");
    const [satellite] = await roundsOf(gameId, "A6NS");
    expect(table1.sharesWithTable).toBe(6);
    expect(satellite.sharesWithTable).toBe(1);
    expect(satellite.boards).toEqual(table1.boards);
    // A circuit table that shares nothing is not told anything.
    const [table2] = await roundsOf(gameId, "A2NS");
    expect(table2).not.toHaveProperty("sharesWithTable");
  });

  it("seats team 1's away pair at the satellite table in round 1", async () => {
    const gameId = await startTeamsGame(6, {
      source: "THURNER_TEAMS",
      thurnerTeams: { teams: 6, boardsPerRound: 3 },
    });
    const [round1] = await roundsOf(gameId, "A1EW");
    expect(placeOf(round1)).toEqual({
      tableNumber: 6,
      side: "EW",
      boards: [1, 2, 3],
    });
  });
});

describe("Stagger (six teams, three boards a round)", () => {
  it("has each pair of tables share a board set through the first stanza", async () => {
    const gameId = await startTeamsGame(6, {
      source: "STAGGER_TEAMS",
      staggerTeams: { teams: 6, boardsPerRound: 3 },
    });
    const [round1] = await roundsOf(gameId, "A1NS");
    expect(round1.sharesWithTable).toBe(4);
  });

  it("moves team 1's away pair through the first stanza, then scores up", async () => {
    const gameId = await startTeamsGame(6, {
      source: "STAGGER_TEAMS",
      staggerTeams: { teams: 6, boardsPerRound: 3 },
    });
    const away = await roundsOf(gameId, "A1EW");
    expect(away.slice(0, 2).map(placeOf)).toEqual([
      { tableNumber: 5, side: "EW", boards: [4, 5, 6] },
      { tableNumber: 3, side: "EW", boards: [1, 2, 3] },
    ]);
    // The first stanza is rounds 1 and 2: the score-up comes after round 2.
    expect(away.map((r) => r.scoreBreakAfter ?? false).slice(0, 2)).toEqual([
      false,
      true,
    ]);
    // Table 3's own round 1 is against team 5's away pair.
    const [visitor] = await roundsOf(gameId, "A5EW");
    expect(placeOf(visitor)).toEqual({
      tableNumber: 3,
      side: "EW",
      boards: [7, 8, 9],
    });
  });
});

describe("a library movement whose match rooms play in different rounds", () => {
  it("pairs the two rooms, so each match is scored once and shares 20 VP", async () => {
    const { listTeamMovements } =
      await import("@/modules/movement-catalog/server");
    const teams = 5;
    const [stored] = await listTeamMovements(teams);
    const gameId = await startTeamsGame(teams, {
      source: "TEAMS_SPEC",
      specId: stored.id,
      boardsPerRound: stored.boardsPerRound,
    });
    const { requireGameDb } = await import("@/db/games");
    const { boards } = await import("@/db/games/tables/boards");
    const { confirmBoardResult } =
      await import("@/db/games/actions/set-board-result");
    const db = requireGameDb(gameId);
    const rows = await db.select().from(boards);
    // Every room plays 3NT= (+400), except team 1's first home board: 4S=
    // (+420), so team 1 wins that match by 1 IMP. The gain only counts if the
    // match's other room, played in another round, is paired with it.
    const [firstHomeBoard] = rows
      .filter((r) => r.tableNumber === 1)
      .sort(
        (a, b) =>
          a.roundNumber - b.roundNumber || a.boardNumber - b.boardNumber,
      );
    for (const row of rows) {
      const result = (
        row === firstHomeBoard ? "4SN=" : "3NTN="
      ) as BoardOutcome;
      await confirmBoardResult(db, row, result);
    }

    const { computeLeaderboard } =
      await import("@/services/leaderboard-service");
    const standings = await computeLeaderboard(db, gameId);
    const lines = standings.overallScore.lines as {
      teamId: string;
      totalVP: number;
    }[];
    const rounds = Math.max(...rows.map((r) => r.roundNumber));
    const level = 10 * rounds;
    expect(lines.find((l) => l.teamId === "A1NS")!.totalVP).toBeGreaterThan(
      level,
    );
    expect(lines.reduce((sum, l) => sum + l.totalVP, 0)).toBeCloseTo(
      level * teams,
      1,
    );
  });
});
