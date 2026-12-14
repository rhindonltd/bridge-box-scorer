/**
 * Seed a game straight into the data directory in a known, repeatable state.
 *
 * Shared by the manual-test CLI (`seed-e2e-fixture.ts`, `npm run seed:e2e`) and
 * the automated Playwright suite (which spawns that CLI with `--json`). It calls
 * the same server-side building blocks the app uses — create game, select
 * movement, seat pairs, start → materialise, confirm board results, and the
 * withdraw / late-arrival / handover actions — so a seeded game is
 * indistinguishable from one set up by hand.
 *
 * The data directory comes from `DATABASE_URL` / `DATABASE_GAMES_URL`, exactly
 * as for the server.
 */

import { randomUUID } from "node:crypto";

import { createBridgeGame } from "@/db/game-index/actions/create-game";
import { createGameDb } from "@/db/games/actions/create-game";
import { createLoginSession } from "@/db/system/actions/create-login-session";
import { setSectionMovement } from "@/db/games/actions/set-section-movement";
import { setSelectedMovement } from "@/db/game-index/actions/set-selected-movement";
import { createPairWithPlayers } from "@/db/games/actions/create-pair-with-players";
import { startGame } from "@/services/start-game-service";
import { confirmBoardResult } from "@/db/games/actions/set-board-result";
import { createSection } from "@/db/games/actions/create-section";
import { recordLateArrival } from "@/db/games/actions/record-late-arrival";
import { recordWithdrawal } from "@/db/games/actions/record-withdrawal";
import { handoverSeat } from "@/db/games/actions/handover-seat";
import { setAbsenceTreatment } from "@/db/games/actions/set-absence-treatment";
import { addExpectedLateSeat } from "@/db/games/queries/expected-late-seats";
import { updateTimerState } from "@/db/games/actions/update-timer-state";
import { updateCombinedRanking } from "@/db/game-index/actions/update-combined-ranking";
import { buildConfiguredTimerState } from "@/modules/timer";
import { findParticipantSecret } from "@/db/games/queries/find-participant-secret";
import {
  listPairMovements,
  listTeamMovements,
} from "@/modules/movement-catalog/server";
import { recommendMovements } from "@/modules/movement-catalog";
import { requireGameDb } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import { and, eq, isNotNull, max, or } from "drizzle-orm";
import {
  parseScenarioArgs,
  seatsFor,
  sectionLetters,
  type ScenarioArgs,
  type Play,
} from "@/scripts/seed-e2e-scenario";
import type { SelectedMovement } from "@/model/selected-movement";
import type { GameType, GameFormat, ScoringType } from "@/model/game-types";
import type { BoardOutcome } from "@/model/score";
import type { PairSeat, SectionLetter } from "@/model/participants";

/** The named fixtures (`--scoring`). */
export type FixtureKey =
  | "MP"
  | "MP_HOWELL"
  | "XIMP"
  | "TEAMS_IMP_VP"
  | "TEAMS_IMP_AGG"
  | "TEAMS_BAM"
  | "TEAMS_PAB"
  | "TEAMS_LIBRARY"
  | "SWISS_PAIRS_MP"
  | "SWISS_PAIRS_XIMP"
  | "SWISS_TEAMS";

interface FixtureSpec {
  gameType: GameType;
  eventFormat: GameFormat;
  scoringType: ScoringType;
  /** Build the stored movement selection from the resolved sizes. */
  movement: (sizes: {
    tables: number;
    rounds: number;
    bpr: number;
  }) => SelectedMovement;
  /** Human description printed in the summary. */
  label: string;
  /**
   * The movement is a teams library movement for the team count (the first,
   * or `--specId`); its rounds and boards per round come from the library.
   */
  teamsLibrary?: boolean;
  /**
   * The movement is an American Whist: an odd team count, and every round
   * (teams − 1) is played, whatever `--rounds` says.
   */
  americanWhist?: boolean;
}

export const FIXTURES: Record<FixtureKey, FixtureSpec> = {
  MP: {
    gameType: "PAIRS",
    eventFormat: "STANDARD",
    scoringType: "MP",
    label: "Pairs · Matchpoints · standard two-winner Mitchell",
    movement: ({ tables, rounds, bpr }) => ({
      source: "MITCHELL",
      mitchell: { tables, rounds, boardsPerRound: bpr },
    }),
  },
  MP_HOWELL: {
    gameType: "PAIRS",
    eventFormat: "STANDARD",
    scoringType: "MP",
    label: "Pairs · Matchpoints · Howell (one-winner, movement library)",
    // SPEC movements come from the seeded movements DB; specId 1 is a library
    // movement. If your box seeds Howell under a different id, pass --specId.
    movement: ({ bpr }) => ({ source: "SPEC", specId: 1, boardsPerRound: bpr }),
  },
  XIMP: {
    gameType: "PAIRS",
    eventFormat: "STANDARD",
    scoringType: "XIMP",
    label: "Pairs · Cross-IMPs · standard Mitchell",
    movement: ({ tables, rounds, bpr }) => ({
      source: "MITCHELL",
      mitchell: { tables, rounds, boardsPerRound: bpr },
    }),
  },
  TEAMS_IMP_VP: {
    gameType: "TEAMS",
    eventFormat: "STANDARD",
    scoringType: "IMP_VP",
    label: "Teams · IMP (Victory Points) · American Whist",
    americanWhist: true,
    movement: ({ tables, bpr }) => ({
      source: "AMERICAN_WHIST_TEAMS",
      americanWhistTeams: { teams: tables, boardsPerRound: bpr },
    }),
  },
  TEAMS_IMP_AGG: {
    gameType: "TEAMS",
    eventFormat: "STANDARD",
    scoringType: "IMP",
    label: "Teams · IMP (aggregate net IMPs) · American Whist",
    americanWhist: true,
    movement: ({ tables, bpr }) => ({
      source: "AMERICAN_WHIST_TEAMS",
      americanWhistTeams: { teams: tables, boardsPerRound: bpr },
    }),
  },
  TEAMS_BAM: {
    gameType: "TEAMS",
    eventFormat: "STANDARD",
    scoringType: "BAM",
    label: "Teams · Board-a-Match · American Whist",
    americanWhist: true,
    movement: ({ tables, bpr }) => ({
      source: "AMERICAN_WHIST_TEAMS",
      americanWhistTeams: { teams: tables, boardsPerRound: bpr },
    }),
  },
  TEAMS_PAB: {
    gameType: "TEAMS",
    eventFormat: "STANDARD",
    scoringType: "PAB",
    label: "Teams · Point-a-Board · American Whist",
    americanWhist: true,
    movement: ({ tables, bpr }) => ({
      source: "AMERICAN_WHIST_TEAMS",
      americanWhistTeams: { teams: tables, boardsPerRound: bpr },
    }),
  },
  TEAMS_LIBRARY: {
    gameType: "TEAMS",
    eventFormat: "STANDARD",
    scoringType: "IMP_VP",
    label: "Teams · IMP (Victory Points) · teams library movement",
    teamsLibrary: true,
    // Replaced by the library movement in resolveMovement.
    movement: ({ bpr }) => ({
      source: "TEAMS_SPEC",
      specId: 1,
      boardsPerRound: bpr,
    }),
  },
  SWISS_PAIRS_MP: {
    gameType: "PAIRS",
    eventFormat: "SWISS",
    scoringType: "MP",
    label: "Swiss Pairs · Matchpoint→VP (round 1 only; draw the rest live)",
    movement: ({ tables, rounds, bpr }) => ({
      source: "SWISS",
      swiss: { tables, rounds, boardsPerRound: bpr },
    }),
  },
  SWISS_PAIRS_XIMP: {
    gameType: "PAIRS",
    eventFormat: "SWISS",
    scoringType: "XIMP",
    label: "Swiss Pairs · Cross-IMP→VP (round 1 only; draw the rest live)",
    movement: ({ tables, rounds, bpr }) => ({
      source: "SWISS",
      swiss: { tables, rounds, boardsPerRound: bpr },
    }),
  },
  SWISS_TEAMS: {
    gameType: "TEAMS",
    eventFormat: "SWISS",
    scoringType: "IMP_VP",
    label: "Swiss Teams · IMP (VP) (round 1 only; draw the rest live)",
    movement: ({ tables, rounds, bpr }) => ({
      source: "SWISS_TEAMS",
      swissTeams: { teams: tables, rounds, boardsPerRound: bpr },
    }),
  },
};

/**
 * A session timer to configure for every section, in seconds. In a started
 * game the clock is left at the top of round 1, **paused**, so the director
 * presses Start on the Timer screen; in a `prestart` game it is saved as
 * "configured, not started" and begins when the game is started.
 */
export interface TimerInput {
  playSeconds: number;
  moveSeconds: number;
  /** Breaks in the gap after a round, replacing that round's move phase. */
  breaks?: { afterRound: number; seconds: number }[];
  warningSeconds?: number;
}
/** The scenario steps, in typed form (see seed-e2e-scenario.ts for the rules). */
export interface ScenarioInput {
  sections?: number;
  prestart?: boolean;
  empty?: string[];
  expectedLate?: string[];
  lateArrive?: string[];
  /** Seat, optionally with the round: "A1NS" or "A1NS@3". */
  withdraw?: string[];
  handover?: string[];
  /** e.g. { A1NS: "REMOVED" }. */
  treatment?: Record<string, "AVERAGE" | "REMOVED">;
}

export interface SeedGameOptions {
  scoring?: FixtureKey;
  tables?: number;
  rounds?: number;
  boardsPerRound?: number;
  play?: Play;
  specId?: number;
  /**
   * `"fixture"` (default) uses the fixture's own movement (e.g. a Mitchell for
   * MP). `"recommended"` picks exactly the movement the setup screen offers
   * first for the table count — what a director gets by tapping the first card —
   * so tests built on it match a hand-built game. Pairs (standard) only.
   */
  movement?: "fixture" | "recommended";
  eventName?: string;
  /** The game's "Record Opening Lead" option (app default: true). */
  leadCardRequired?: boolean;
  /** The game's "Allow Hand Entry" option (app default: false). */
  handEntry?: boolean;
  scenario?: ScenarioInput;
  /** Configure a session timer for every section (see {@link TimerInput}). */
  timer?: TimerInput;
  /**
   * Multi-section games: whether to also rank all sections together
   * (app default: true). Pass `false` to test per-section rankings only.
   */
  combinedRanking?: boolean;
  /**
   * Seats to leave empty and unmarked in a STARTED Swiss Pairs game, giving an
   * odd field: the single permitted sit-out, which Swiss draws as a bye or
   * half match. Not for other fixtures (use the scenario flags there).
   */
  sitOut?: string[];
  /**
   * How each round of an odd Swiss field is resolved, one entry per round, set
   * in the movement before the start (as on the Swiss setup screen). Swiss
   * Pairs: `BYE` or `HALF` (2 half matches). Swiss Teams: `BYE`, `SHORT` or
   * `LONG` (two adjacent `LONG` rounds form one long triple). Needs an odd
   * field: `sitOut` for pairs, an odd `tables` for teams.
   */
  oddRounds?: string[];
  /**
   * Explicit results for chosen boards, so a test can assert exact scores.
   * Keys are `"<board>"` (that board at every table), `"<board>@<table>"` (at
   * one table) or `"<board>@<table>/<round>"` (one specific play); the most
   * specific match wins. Values are board outcomes such as `"3NTN="`, `"4SN+1"`
   * or `"PASS"`. Boards with no matching key keep the default spread of
   * results, so a game can pin only the boards it cares about.
   */
  outcomes?: Record<string, string>;
  /**
   * Plays to leave UNPLAYED even though the rest of the game is played, so a
   * test can have real pairs play that board through the UI and then read the
   * scored traveller. Keys are `"<board>@<table>"` or `"<board>@<table>/<round>"`.
   */
  holdBack?: string[];
  /**
   * After the scenario steps (withdrawals, late arrivals, …), play every board
   * still waiting to be played. `play: "all"` can't be combined with those
   * steps (nothing would be left for them to act on), so a test that wants a
   * COMPLETE game that also has an absent pair seeds `play: "partial"` plus
   * `finish: true`. Boards the scenario made absent are not played, and
   * `holdBack` plays are still left alone.
   */
  finish?: boolean;
  /** Print every seat's token in the CLI report. */
  tokens?: boolean;
}

/** Whether `holdBack` names this play (by `"board@table"` or `"board@table/round"`). */
export function isHeldBack(
  holdBack: string[] | undefined,
  play: { board: number; table: number; round: number },
): boolean {
  if (!holdBack) return false;
  const { board, table, round } = play;
  return (
    holdBack.includes(`${board}@${table}/${round}`) ||
    holdBack.includes(`${board}@${table}`)
  );
}

/**
 * The explicit outcome for one play of a board, if `outcomes` names one: the
 * `"board@table/round"` key first, then `"board@table"`, then `"board"`.
 */
export function pickOutcome(
  outcomes: Record<string, string> | undefined,
  play: { board: number; table: number; round: number },
): string | undefined {
  if (!outcomes) return undefined;
  const { board, table, round } = play;
  return (
    outcomes[`${board}@${table}/${round}`] ??
    outcomes[`${board}@${table}`] ??
    outcomes[`${board}`]
  );
}

/** One seat a device can hold, with the token to plant to play it. */
export interface SeededSeat {
  seat: string;
  token: string;
  /** "First Last & First Last". */
  names: string;
  /** Who sits there now. */
  role: "original" | "late" | "arriving";
}

export interface SeedGameResult {
  gameId: string;
  eventName: string;
  directorToken: string;
  fixtureLabel: string;
  gameType: GameType;
  eventFormat: GameFormat;
  scoringType: ScoringType;
  tables: number;
  rounds: number;
  boardsPerRound: number;
  sections: string[];
  movement: SelectedMovement;
  started: boolean;
  boardsPlayed: number;
  /** Seats a device can play, keyed by seat (excludes withdrawn / empty). */
  seats: Record<string, SeededSeat>;
  /** Tokens deliberately retired (withdrawal / handover): must be rejected. */
  retiredTokens: Record<string, string>;
  withdrawnSeats: string[];
  /** Seats left empty and unmarked (pre-start only). */
  emptySeats: string[];
  /** Seats still empty and marked expected late. */
  expectedLateSeats: string[];
  notes: string[];
}

/** Two memorable player names for a seat, so the seating is easy to recognise. */
export function playersFor(
  seat: string,
  prefix = "P",
): {
  player1: { firstName: string; lastName: string };
  player2: { firstName: string; lastName: string };
} {
  return {
    player1: { firstName: `${prefix}${seat}`, lastName: "North" },
    player2: { firstName: `${prefix}${seat}`, lastName: "South" },
  };
}

const namesOf = (p: ReturnType<typeof playersFor>) =>
  `${p.player1.firstName} ${p.player1.lastName} & ${p.player2.firstName} ${p.player2.lastName}`;

/** Turn the typed scenario into the CLI flags the shared parser validates. */
export function scenarioToArgv(scenario: ScenarioInput = {}): string[] {
  const argv: string[] = [];
  const list = (flag: string, seats?: string[]) => {
    if (seats && seats.length > 0) argv.push(flag, seats.join(","));
  };
  if (scenario.sections !== undefined) {
    argv.push("--sections", String(scenario.sections));
  }
  if (scenario.prestart) argv.push("--prestart");
  list("--empty", scenario.empty);
  list("--expectedLate", scenario.expectedLate);
  list("--lateArrive", scenario.lateArrive);
  list("--withdraw", scenario.withdraw);
  list("--handover", scenario.handover);
  const treatments = Object.entries(scenario.treatment ?? {}).map(
    ([seat, t]) => `${seat}=${t}`,
  );
  list("--treatment", treatments);
  return argv;
}

/**
 * Resolve the movement for this game: the fixture's own, or — with
 * `movement: "recommended"` — the first recommendation the setup screen offers
 * for the table count. Returns the selection plus its rounds / boards-per-round.
 */
async function resolveMovement(
  fixture: FixtureSpec,
  opts: { tables: number; rounds: number; bpr: number; specId?: number },
  mode: "fixture" | "recommended",
): Promise<{ movement: SelectedMovement; rounds: number; bpr: number }> {
  if (mode === "recommended") {
    if (fixture.gameType !== "PAIRS" || fixture.eventFormat !== "STANDARD") {
      throw new Error(
        `movement: "recommended" is only for standard pairs fixtures (MP / XIMP).`,
      );
    }
    const specs = await listPairMovements(opts.tables);
    const [first] = recommendMovements(opts.tables, specs);
    if (!first) {
      throw new Error(`No recommended movement for ${opts.tables} tables.`);
    }
    const movement: SelectedMovement =
      first.specRef.source === "generated"
        ? { source: "MITCHELL", mitchell: first.specRef.spec }
        : {
            source: "SPEC",
            specId: first.specRef.id,
            boardsPerRound: first.boardsPerRound,
          };
    return { movement, rounds: first.rounds, bpr: first.boardsPerRound };
  }

  if (fixture.teamsLibrary) {
    const library = await listTeamMovements(opts.tables);
    const chosen = opts.specId
      ? library.find((m) => m.id === opts.specId)
      : library[0];
    if (!chosen) {
      throw new Error(`No teams library movement for ${opts.tables} tables.`);
    }
    return {
      movement: {
        source: "TEAMS_SPEC",
        specId: chosen.id,
        boardsPerRound: chosen.boardsPerRound,
      },
      rounds: chosen.rounds,
      bpr: chosen.boardsPerRound,
    };
  }

  if (fixture.americanWhist) {
    return {
      movement: fixture.movement({
        tables: opts.tables,
        rounds: opts.tables - 1,
        bpr: opts.bpr,
      }),
      rounds: opts.tables - 1,
      bpr: opts.bpr,
    };
  }

  let movement = fixture.movement({
    tables: opts.tables,
    rounds: opts.rounds,
    bpr: opts.bpr,
  });
  if (opts.specId && movement.source === "SPEC") {
    movement = { ...movement, specId: opts.specId };
  }
  return { movement, rounds: opts.rounds, bpr: opts.bpr };
}

/**
 * Add the per-round odd-field plan (`--oddRounds`) to a Swiss movement. The
 * plan only means something with an odd field, so it throws a plain-English
 * error if the field is even, the length is wrong, or an entry isn't valid.
 */
export function withOddRounds(
  movement: SelectedMovement,
  plan: string[],
  tables: number,
  pairsSitOut: boolean,
): SelectedMovement {
  const upper = plan.map((p) => p.toUpperCase());
  if (movement.source === "SWISS") {
    if (!pairsSitOut) {
      throw new Error(
        "--oddRounds on Swiss Pairs needs an odd field: add --sitOut <seat>.",
      );
    }
    if (upper.length !== movement.swiss.rounds) {
      throw new Error(
        `--oddRounds needs one entry per round (${movement.swiss.rounds}); got ${upper.length}.`,
      );
    }
    const bad = upper.find((p) => p !== "BYE" && p !== "HALF");
    if (bad) {
      throw new Error(
        `--oddRounds: "${bad}" is not valid for Swiss Pairs. Use BYE or HALF.`,
      );
    }
    return {
      source: "SWISS",
      swiss: {
        ...movement.swiss,
        oddHandling: "HALF_MATCHES",
        oddRoundPlan: upper.map((p) => (p === "HALF" ? "HALF_MATCHES" : "BYE")),
      },
    };
  }
  if (movement.source === "SWISS_TEAMS") {
    if (tables % 2 === 0) {
      throw new Error(
        "--oddRounds on Swiss Teams needs an odd team count: use an odd --tables.",
      );
    }
    if (upper.length !== movement.swissTeams.rounds) {
      throw new Error(
        `--oddRounds needs one entry per round (${movement.swissTeams.rounds}); got ${upper.length}.`,
      );
    }
    const bad = upper.find((p) => !["BYE", "SHORT", "LONG"].includes(p));
    if (bad) {
      throw new Error(
        `--oddRounds: "${bad}" is not valid for Swiss Teams. Use BYE, SHORT or LONG.`,
      );
    }
    // Each long triple is two adjacent LONG rounds sharing a group id.
    let group = -1;
    let runLength = 0;
    const oddRoundPlan = upper.map((p) => {
      if (p !== "LONG") {
        if (runLength % 2 === 1) {
          throw new Error(
            "--oddRounds: LONG rounds come in adjacent pairs (a long triple spans two rounds).",
          );
        }
        runLength = 0;
        return p as "BYE" | "SHORT";
      }
      if (runLength % 2 === 0) group += 1;
      runLength += 1;
      return { kind: "LONG" as const, group };
    });
    if (runLength % 2 === 1) {
      throw new Error(
        "--oddRounds: LONG rounds come in adjacent pairs (a long triple spans two rounds).",
      );
    }
    return {
      source: "SWISS_TEAMS",
      swissTeams: {
        ...movement.swissTeams,
        oddHandling: "TRIPLE",
        oddRoundPlan,
      },
    };
  }
  throw new Error("--oddRounds is only for the Swiss fixtures.");
}
/** Throws a readable error for the two table-count parity rules. */
function checkParity(
  scoring: FixtureKey,
  fixture: FixtureSpec,
  tables: number,
  mode: "fixture" | "recommended",
) {
  const mitchellLike = scoring === "MP" || scoring === "XIMP";
  if (mode === "fixture" && mitchellLike && tables % 2 === 0) {
    throw new Error(
      `A standard Mitchell (${scoring}) needs an ODD --tables (try 3 or 5); got ${tables}. ` +
        `For an even field use movement "recommended" (e.g. a Howell).`,
    );
  }
  if (fixture.americanWhist && tables % 2 === 0) {
    throw new Error(
      `An American Whist fixture (${scoring}) needs an ODD --tables (try 3 or 5); got ${tables}.`,
    );
  }
}

/** Create, seat, start, play and apply scenario steps; returns everything a test needs. */
export async function seedGame(
  opts: SeedGameOptions = {},
): Promise<SeedGameResult> {
  const scoring = opts.scoring ?? "MP";
  const fixture = FIXTURES[scoring];
  if (!fixture) {
    throw new Error(
      `Unknown scoring "${scoring}". One of: ${Object.keys(FIXTURES).join(", ")}`,
    );
  }
  const mode = opts.movement ?? "fixture";
  const mitchellLike = scoring === "MP" || scoring === "XIMP";
  const tables =
    opts.tables ??
    ((mitchellLike && mode === "fixture") || fixture.americanWhist ? 3 : 4);
  const play: Play = opts.play ?? "none";
  checkParity(scoring, fixture, tables, mode);

  const resolved = await resolveMovement(
    fixture,
    {
      tables,
      rounds: opts.rounds ?? 2,
      bpr: opts.boardsPerRound ?? 3,
      specId: opts.specId,
    },
    mode,
  );

  // Validate the scenario before anything is written.
  const scenario: ScenarioArgs = parseScenarioArgs(
    scenarioToArgv(opts.scenario),
    {
      tables,
      rounds: resolved.rounds,
      play,
      boardPooledPairs: mitchellLike,
    },
  );
  const sectionList = sectionLetters(scenario.sections);
  if (opts.oddRounds && opts.oddRounds.length > 0) {
    resolved.movement = withOddRounds(
      resolved.movement,
      opts.oddRounds,
      tables,
      (opts.sitOut?.length ?? 0) > 0,
    );
  }

  // 1. Create the game-index row + the per-game db (seeds section A).
  const eventName = opts.eventName ?? `E2E ${scoring}`;
  const game = await createBridgeGame({
    eventName,
    director: "E2E Director",
    gameType: fixture.gameType,
    eventFormat: fixture.eventFormat,
    scoringType: fixture.scoringType,
    sectionName: "A",
    eventDate: new Date().toISOString().slice(0, 10),
    tables,
    ...(opts.leadCardRequired !== undefined
      ? { leadCardRequired: opts.leadCardRequired }
      : {}),
    ...(opts.handEntry !== undefined
      ? { handEntryEnabled: opts.handEntry }
      : {}),
  });
  const gameId = game.gameId;
  await createGameDb(gameId, tables);
  for (const section of sectionList.slice(1)) {
    await createSection(gameId, { section, tables });
  }

  // 2. A real DIRECTOR session the HTTP routes and socket guards accept.
  const directorToken = `e2e-${randomUUID()}`;
  await createLoginSession({ token: directorToken, gameId, role: "DIRECTOR" });

  // 3. Select the movement on the game-index row AND every section row (the
  //    leaderboard classifier prefers the former, start reads the latter).
  await setSelectedMovement(gameId, resolved.movement);
  for (const section of sectionList) {
    await setSectionMovement(gameId, section, resolved.movement);
  }

  if (opts.combinedRanking === false) {
    await updateCombinedRanking(gameId, false);
  }
  // 4. Seat the field, except the empty / expected-late seats.
  const lateSeats = new Set<string>(scenario.expectedLate);
  const emptySeats = new Set<string>(scenario.empty);
  const sitOutSeats = new Set<string>(opts.sitOut ?? []);
  if (sitOutSeats.size > 0) {
    if (fixture.eventFormat !== "SWISS" || fixture.gameType !== "PAIRS") {
      throw new Error(
        `--sitOut is only for the Swiss Pairs fixtures (SWISS_PAIRS_MP, SWISS_PAIRS_XIMP); got ${scoring}.`,
      );
    }
    if (sitOutSeats.size > 1) {
      throw new Error(
        "--sitOut takes one seat: a session allows at most one sit-out.",
      );
    }
    const valid = new Set<string>(seatsFor(tables, 1));
    for (const seat of sitOutSeats) {
      if (!valid.has(seat)) {
        throw new Error(
          `--sitOut: "${seat}" is not a seat. Use e.g. A4EW (section A, table 1 to ${tables}, NS/EW).`,
        );
      }
    }
  }
  const live = new Map<string, SeededSeat>();
  for (const seat of seatsFor(tables, scenario.sections)) {
    if (lateSeats.has(seat) || emptySeats.has(seat) || sitOutSeats.has(seat)) {
      continue;
    }
    const pair = playersFor(seat);
    const secretKey = randomUUID();
    await createPairWithPlayers(gameId, {
      initialSeat: seat as PairSeat,
      ...pair,
      secretKey,
      teamName:
        fixture.gameType === "TEAMS" && seat.endsWith("NS")
          ? `Team ${seat}`
          : null,
    });
    live.set(seat, {
      seat,
      token: secretKey,
      names: namesOf(pair),
      role: "original",
    });
  }
  if (lateSeats.size > 0) {
    const db = await requireGameDb(gameId);
    for (const seat of lateSeats)
      await addExpectedLateSeat(db, seat as PairSeat);
  }

  // 5–6. Start and play (skipped for a pre-start fixture).
  let boardsPlayed = 0;
  if (!scenario.prestart) {
    const validation = await startGame(gameId);
    if (!validation.canStart) {
      throw new Error(
        `startGame rejected the fixture:\n` +
          validation.problems
            .map((p) => `  - [${p.section ?? "?"}] ${p.message}`)
            .join("\n"),
      );
    }
    boardsPlayed = await confirmBoards(
      gameId,
      play,
      lateSeats,
      opts.outcomes,
      opts.holdBack,
    );
  }

  // 6b. The session timer. Written straight to each section's saved state, as
  //     the Timer screen would; the director starts the clock from there.
  if (opts.timer) {
    await saveTimers(
      gameId,
      sectionList,
      opts.timer,
      resolved,
      fixture.eventFormat === "SWISS",
      !scenario.prestart,
    );
  }
  // 7. Scenario steps, in the order a real session would hit them.
  const notes: string[] = [];
  const retiredTokens: Record<string, string> = {};

  for (const seat of scenario.lateArrive) {
    const pair = playersFor(seat, "Late");
    const secretKey = randomUUID();
    await createPairWithPlayers(gameId, {
      initialSeat: seat,
      ...pair,
      secretKey,
      teamName: null,
    });
    const result = await recordLateArrival(gameId, seat);
    notes.push(
      result.late
        ? `${seat}: late pair seated — arrived in round ${result.arrivalRound} (status "Late"). Its earlier boards are absent; its round ${result.arrivalRound}+ boards are left for you to play.`
        : `${seat}: pair seated, but not recorded as late (no results beyond round 1).`,
    );
    live.set(seat, {
      seat,
      token: secretKey,
      names: namesOf(pair),
      role: "late",
    });
  }

  const withdrawnSeats: string[] = [];
  for (const { seat, fromRound } of scenario.withdraw) {
    const round = fromRound ?? (await nextRoundToPlay(gameId, seat));
    const result = await recordWithdrawal(gameId, seat, round);
    if (!result.ok)
      throw new Error(`--withdraw ${seat}@${round}: ${result.error}`);
    notes.push(
      `${seat}: withdrawn from round ${round} (${result.absentBoards} board${result.absentBoards === 1 ? "" : "s"} absent). Its old device token is now dead.`,
    );
    const original = live.get(seat);
    if (original) retiredTokens[seat] = original.token;
    live.delete(seat);
    withdrawnSeats.push(seat);
  }

  for (const seat of scenario.handover) {
    const pair = playersFor(seat, "Sub");
    const secretKey = randomUUID();
    const result = await handoverSeat(gameId, {
      seat,
      realPair: pair,
      secretKey,
      teamsGame: fixture.gameType === "TEAMS",
    });
    if (!result.ok) throw new Error(`--handover ${seat}: ${result.error}`);
    notes.push(
      `${seat}: handed over to ${namesOf(pair)} (the "Substituted" row on the Pairs screen).`,
    );
    const original = live.get(seat);
    if (original) retiredTokens[seat] = original.token;
    live.set(seat, {
      seat,
      token: secretKey,
      names: namesOf(pair),
      role: "arriving",
    });
  }

  for (const { seat, treatment } of scenario.treatment) {
    const ok = await setAbsenceTreatment(gameId, seat, treatment);
    if (!ok) throw new Error(`--treatment ${seat}: nothing to apply it to.`);
    notes.push(
      `${seat}: missed boards set to ${treatment === "AVERAGE" ? "AVE−/AVE+" : "Remove"}.`,
    );
  }

  if (opts.finish && !scenario.prestart) {
    boardsPlayed += await confirmBoards(
      gameId,
      "all",
      lateSeats,
      opts.outcomes,
      opts.holdBack,
    );
  }
  // Cross-check every live token against the server's own resolution, so a
  // test never plants a token the server would reject.
  for (const s of live.values()) {
    const secret = await findParticipantSecret(gameId, s.seat);
    if (secret !== s.token) {
      throw new Error(`Seeded token for ${s.seat} does not match the server.`);
    }
  }

  return {
    gameId,
    eventName,
    directorToken,
    fixtureLabel: fixture.label,
    gameType: fixture.gameType,
    eventFormat: fixture.eventFormat,
    scoringType: fixture.scoringType,
    tables,
    rounds: resolved.rounds,
    boardsPerRound: resolved.bpr,
    sections: sectionList,
    movement: resolved.movement,
    started: !scenario.prestart,
    boardsPlayed,
    seats: Object.fromEntries([...live].sort(([a], [b]) => a.localeCompare(b))),
    retiredTokens,
    withdrawnSeats,
    emptySeats: [...emptySeats],
    expectedLateSeats: [...lateSeats].filter(
      (s) => !scenario.lateArrive.includes(s as PairSeat),
    ),
    notes,
  };
}

/** Save the configured timer for every section (see {@link TimerInput}). */
async function saveTimers(
  gameId: string,
  sections: string[],
  timer: TimerInput,
  resolved: { rounds: number; bpr: number },
  swiss: boolean,
  started: boolean,
): Promise<void> {
  if (timer.playSeconds < 1 || timer.moveSeconds < 0) {
    throw new Error("--timer needs a play time of 1 second or more.");
  }
  const configured = buildConfiguredTimerState({
    boardsPerRound: resolved.bpr,
    totalRounds: resolved.rounds,
    playDuration: timer.playSeconds,
    moveDuration: timer.moveSeconds,
    timingMode: "perRound",
    breaks: (timer.breaks ?? []).map((b) => ({
      afterRound: b.afterRound,
      mode: "duration" as const,
      durationSeconds: b.seconds,
    })),
    warningSeconds: timer.warningSeconds,
    requiresDrawBetweenRounds: swiss || undefined,
  });
  // A started game's clock sits at the top of round 1, paused (what the
  // server builds when it starts one); a pre-start game keeps the configured,
  // not-started state, which the start promotes into a running clock.
  const state = started
    ? {
        ...configured,
        phase: "play" as const,
        remainingMs: timer.playSeconds * 1000,
      }
    : configured;
  for (const section of sections) {
    await updateTimerState(gameId, section as SectionLetter, state);
  }
}
/** The first round after the latest one with a result in the seat's section. */
async function nextRoundToPlay(gameId: string, seat: string): Promise<number> {
  const db = await requireGameDb(gameId);
  const section = seat.charAt(0);
  const latest = await db
    .select({ round: max(boards.roundNumber) })
    .from(boards)
    .where(
      and(
        eq(boards.section, section),
        or(
          isNotNull(boards.confirmedResult),
          isNotNull(boards.directorOverrideResult),
        ),
      ),
    )
    .get();
  return (latest?.round ?? 0) + 1;
}

/**
 * Confirm materialised playable (NOT_PLAYED) boards per the --play mode, with a
 * mix of results so the leaderboard isn't a flat tie. Returns how many were
 * confirmed. Sit-out / half-average boards are left alone (never player-played),
 * as are boards against a still-empty expected-late seat.
 */
async function confirmBoards(
  gameId: string,
  play: Play,
  emptySeats: Set<string>,
  outcomes?: Record<string, string>,
  holdBack?: string[],
): Promise<number> {
  if (play === "none") return 0;

  const db = await requireGameDb(gameId);
  const rows = await db
    .select({
      section: boards.section,
      roundNumber: boards.roundNumber,
      tableNumber: boards.tableNumber,
      boardNumber: boards.boardNumber,
      ns: boards.ns,
      ew: boards.ew,
    })
    .from(boards)
    .where(eq(boards.status, "NOT_PLAYED"));

  // A small spread of outcomes so pairs/teams don't all tie on every board.
  const RESULTS = [
    "3NTN=",
    "4SN+1",
    "4HS=",
    "3NTN-1",
    "2SE=",
  ] as unknown as BoardOutcome[];

  const maxRound = rows.reduce((m, r) => Math.max(m, r.roundNumber), 0);
  const half = Math.ceil(maxRound / 2);

  let n = 0;
  for (const r of rows) {
    if (play === "round1" && r.roundNumber !== 1) continue;
    if (play === "partial" && r.roundNumber > half) continue;
    // Nobody sits an expected-late seat yet, so these boards can't be played.
    if (emptySeats.has(r.ns) || emptySeats.has(r.ew)) continue;
    if (
      isHeldBack(holdBack, {
        board: r.boardNumber,
        table: r.tableNumber,
        round: r.roundNumber,
      })
    ) {
      continue;
    }

    await confirmBoardResult(
      db,
      {
        section: r.section,
        roundNumber: r.roundNumber,
        tableNumber: r.tableNumber,
        boardNumber: r.boardNumber,
      },
      (pickOutcome(outcomes, {
        board: r.boardNumber,
        table: r.tableNumber,
        round: r.roundNumber,
      }) as BoardOutcome | undefined) ??
        RESULTS[(r.tableNumber + r.boardNumber) % RESULTS.length],
    );
    n++;
  }
  return n;
}
