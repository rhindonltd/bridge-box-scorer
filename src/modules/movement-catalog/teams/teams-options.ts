import {
  isAmericanWhistTeamCount,
  isStaggerTeamCount,
  roundsToMeetEveryTeam,
} from "@/model/selected-movement";
import type { TeamsCatalogMovementSummary } from "@/modules/movement-catalog/catalog-summary";
import type { MovementByTable } from "@/modules/movement-catalog/display/movement-data";
import {
  generateAmericanWhistTeams,
  type AmericanWhistTeamsSpec,
} from "@/modules/movement-catalog/teams/american-whist-teams/american-whist-teams";
import {
  CIRCULATION_ROUNDS,
  CIRCULATION_TEAMS,
  generateCirculationTeams,
  type CirculationTeamsSpec,
} from "@/modules/movement-catalog/teams/circulation-teams/circulation-teams";
import {
  generateThurnerTeams,
  type ThurnerTeamsSpec,
} from "@/modules/movement-catalog/teams/thurner-teams/thurner-teams";
import {
  generateStaggerTeams,
  type StaggerTeamsSpec,
} from "@/modules/movement-catalog/teams/stagger-teams/stagger-teams";
import {
  HEAD_TO_HEAD_ROUNDS,
  HEAD_TO_HEAD_TEAMS,
  generateHeadToHeadTeams,
  type HeadToHeadTeamsSpec,
} from "@/modules/movement-catalog/teams/head-to-head-teams/head-to-head-teams";
import type { Tables } from "@/model/movement";
import type { SelectedMovement } from "@/model/selected-movement";

/**
 * The movements a Teams game can choose for its team count: American Whist
 * (generated, odd team counts), Circulation (generated, four teams) and
 * Thurner and Stagger (generated, even team counts) and a head-to-head
 * (generated, two teams) at a range of boards per round, and the teams
 * library's movements. The picker
 * groups them by the boards a team plays.
 */

/** Where a teams movement option comes from. */
export type TeamsMovementRef =
  | { source: "americanWhist"; spec: AmericanWhistTeamsSpec }
  | { source: "circulation"; spec: CirculationTeamsSpec }
  | { source: "thurner"; spec: ThurnerTeamsSpec }
  | { source: "stagger"; spec: StaggerTeamsSpec }
  | { source: "headToHead"; spec: HeadToHeadTeamsSpec }
  | { source: "library"; id: number };

/** One teams movement the director can pick. */
export interface TeamsMovementOption {
  name: string;
  rounds: number;
  boardsPerRound: number;
  /** Boards each team plays (rounds × boards per round): the grouping key. */
  boardsPerTeam: number;
  /** Distinct boards in play across the session. */
  boardsInPlay: number;
  ref: TeamsMovementRef;
}

/** The section movement a director saves by picking this option. */
export function teamsOptionSelection(
  option: TeamsMovementOption,
): SelectedMovement {
  const { ref } = option;
  switch (ref.source) {
    case "americanWhist":
      return { source: "AMERICAN_WHIST_TEAMS", americanWhistTeams: ref.spec };
    case "circulation":
      return { source: "CIRCULATION_TEAMS", circulationTeams: ref.spec };
    case "thurner":
      return { source: "THURNER_TEAMS", thurnerTeams: ref.spec };
    case "stagger":
      return { source: "STAGGER_TEAMS", staggerTeams: ref.spec };
    case "headToHead":
      return { source: "HEAD_TO_HEAD_TEAMS", headToHeadTeams: ref.spec };
    case "library":
      return {
        source: "TEAMS_SPEC",
        specId: ref.id,
        boardsPerRound: option.boardsPerRound,
      };
  }
}

/**
 * The boards-per-round range the generated teams movements with a free boards
 * per round (American Whist, Thurner) are offered at, kept to sessions where a
 * team plays between `min` and `max` boards.
 */
const GENERATED_TEAMS_BOARDS_PER_ROUND = { min: 2, max: 12 } as const;
const GENERATED_TEAMS_BOARDS_PER_TEAM = { min: 12, max: 36 } as const;

/** The boards per round to offer a movement of `rounds` rounds at. */
function boardsPerRoundOptions(rounds: number): number[] {
  const options: number[] = [];
  for (
    let boardsPerRound = GENERATED_TEAMS_BOARDS_PER_ROUND.min;
    boardsPerRound <= GENERATED_TEAMS_BOARDS_PER_ROUND.max;
    boardsPerRound++
  ) {
    const boardsPerTeam = rounds * boardsPerRound;
    if (
      boardsPerTeam >= GENERATED_TEAMS_BOARDS_PER_TEAM.min &&
      boardsPerTeam <= GENERATED_TEAMS_BOARDS_PER_TEAM.max
    ) {
      options.push(boardsPerRound);
    }
  }
  return options;
}

/** The American Whist options for a team count (none for an even count). */
export function americanWhistOptions(teams: number): TeamsMovementOption[] {
  if (!isAmericanWhistTeamCount(teams)) return [];
  const rounds = roundsToMeetEveryTeam(teams);
  return boardsPerRoundOptions(rounds).map((boardsPerRound) => ({
    // Clubs know the teams American Whist as an all-play-all.
    name: "All Play All",
    rounds,
    boardsPerRound,
    boardsPerTeam: rounds * boardsPerRound,
    boardsInPlay: teams * boardsPerRound,
    ref: { source: "americanWhist" as const, spec: { teams, boardsPerRound } },
  }));
}

/**
 * The Circulation options (four teams only): one to three boards to a table
 * at the start of each round, so a team plays 12, 24 or 36 boards.
 */
export function circulationOptions(teams: number): TeamsMovementOption[] {
  if (teams !== CIRCULATION_TEAMS) return [];
  return [1, 2, 3].map((boardsPerTable) => {
    const boardsPerRound = boardsPerTable * CIRCULATION_TEAMS;
    const boardsPerTeam = CIRCULATION_ROUNDS * boardsPerRound;
    return {
      name: "Circulation",
      rounds: CIRCULATION_ROUNDS,
      boardsPerRound,
      boardsPerTeam,
      boardsInPlay: boardsPerTeam,
      ref: { source: "circulation" as const, spec: { boardsPerRound } },
    };
  });
}

/**
 * The team counts Thurner is offered for. The generator builds one for more
 * counts (see `isThurnerTeamCount`), but it is only recommended for these.
 */
const THURNER_RECOMMENDED_TEAMS: readonly number[] = [6, 8, 14];

/**
 * The Thurner options for a team count (none unless it is one Thurner is
 * recommended for), at each boards per round in the same range as American
 * Whist. Its circuit tables play teams − 1 board sets.
 */
export function thurnerOptions(teams: number): TeamsMovementOption[] {
  if (!THURNER_RECOMMENDED_TEAMS.includes(teams)) return [];
  const rounds = roundsToMeetEveryTeam(teams);
  return boardsPerRoundOptions(rounds).map((boardsPerRound) => ({
    name: "Thurner",
    rounds,
    boardsPerRound,
    boardsPerTeam: rounds * boardsPerRound,
    boardsInPlay: (teams - 1) * boardsPerRound,
    ref: { source: "thurner" as const, spec: { teams, boardsPerRound } },
  }));
}

/**
 * The Stagger options for a team count (none for an odd count), at each
 * boards per round in the same range as American Whist. Its two stanzas play
 * teams board sets between them.
 */
export function staggerOptions(teams: number): TeamsMovementOption[] {
  if (!isStaggerTeamCount(teams)) return [];
  const rounds = roundsToMeetEveryTeam(teams);
  return boardsPerRoundOptions(rounds).map((boardsPerRound) => ({
    name: "Stagger",
    rounds,
    boardsPerRound,
    boardsPerTeam: rounds * boardsPerRound,
    boardsInPlay: teams * boardsPerRound,
    ref: { source: "stagger" as const, spec: { teams, boardsPerRound } },
  }));
}

/**
 * The head-to-head options (two teams only), at each even boards per stanza in
 * the same range as American Whist, so the tables can swap halves.
 */
export function headToHeadOptions(teams: number): TeamsMovementOption[] {
  if (teams !== HEAD_TO_HEAD_TEAMS) return [];
  return boardsPerRoundOptions(HEAD_TO_HEAD_ROUNDS)
    .filter((boardsPerRound) => boardsPerRound % 2 === 0)
    .map((boardsPerRound) => ({
      name: "Head to Head",
      rounds: HEAD_TO_HEAD_ROUNDS,
      boardsPerRound,
      boardsPerTeam: HEAD_TO_HEAD_ROUNDS * boardsPerRound,
      boardsInPlay: HEAD_TO_HEAD_ROUNDS * boardsPerRound,
      ref: { source: "headToHead" as const, spec: { boardsPerRound } },
    }));
}

/**
 * Every movement a Teams game of `teams` teams can choose: American Whist and
 * Circulation first, then the library's movements (as `listTeamMovements`
 * returns them).
 */
export function teamsMovementOptions(
  teams: number,
  library: TeamsCatalogMovementSummary[],
): TeamsMovementOption[] {
  return [
    ...americanWhistOptions(teams),
    ...circulationOptions(teams),
    ...thurnerOptions(teams),
    ...staggerOptions(teams),
    ...headToHeadOptions(teams),
    ...library.map((movement) => ({
      name: movement.name,
      rounds: movement.rounds,
      boardsPerRound: movement.boardsPerRound,
      boardsPerTeam: movement.rounds * movement.boardsPerRound,
      boardsInPlay: movement.boards,
      ref: { source: "library" as const, id: movement.id },
    })),
  ];
}

/**
 * An American Whist laid out by table for the movement preview, each round
 * showing the home team (NS) and visiting team (EW) by number, as the library
 * preview does.
 */
export function americanWhistPreview(
  spec: AmericanWhistTeamsSpec,
): MovementByTable[] {
  return teamsPreview(generateAmericanWhistTeams(spec));
}

/**
 * A Circulation laid out by table for the movement preview: each round shows
 * the home and visiting team and the round's boards (which every table plays).
 */
export function circulationPreview(
  spec: CirculationTeamsSpec,
): MovementByTable[] {
  return teamsPreview(generateCirculationTeams(spec));
}

/**
 * A Circulation by table for setting out the boards: each round shows only the
 * boards the table starts on (its quarter of the round's boards), which is
 * what goes on the table before the round begins.
 */
export function circulationSetOut(
  spec: CirculationTeamsSpec,
): MovementByTable[] {
  const quarter = spec.boardsPerRound / CIRCULATION_TEAMS;
  return circulationPreview(spec).map((table) => ({
    ...table,
    rounds: table.rounds.map((round) => {
      const boardStart = round.boardStart + (table.tableNumber - 1) * quarter;
      return { ...round, boardStart, boardEnd: boardStart + quarter - 1 };
    }),
  }));
}

/**
 * A Thurner laid out by table for the movement preview, each round showing the
 * home team (NS) and visiting team (EW) by number.
 */
export function thurnerPreview(spec: ThurnerTeamsSpec): MovementByTable[] {
  return teamsPreview(generateThurnerTeams(spec));
}

/**
 * A Stagger laid out by table for the movement preview, each round showing the
 * home team (NS) and visiting team (EW) by number.
 */
export function staggerPreview(spec: StaggerTeamsSpec): MovementByTable[] {
  return teamsPreview(generateStaggerTeams(spec));
}

/**
 * A head-to-head laid out by table for the movement preview: each stanza shows
 * the teams at each table and the stanza's boards (which both tables play).
 */
export function headToHeadPreview(
  spec: HeadToHeadTeamsSpec,
): MovementByTable[] {
  return teamsPreview(generateHeadToHeadTeams(spec));
}

/**
 * A head-to-head by table for setting out the boards: each stanza shows only
 * the half of its boards the table starts on.
 */
export function headToHeadSetOut(spec: HeadToHeadTeamsSpec): MovementByTable[] {
  const half = spec.boardsPerRound / 2;
  return headToHeadPreview(spec).map((table) => ({
    ...table,
    rounds: table.rounds.map((round) => {
      const boardStart = round.boardStart + (table.tableNumber - 1) * half;
      return { ...round, boardStart, boardEnd: boardStart + half - 1 };
    }),
  }));
}

/** A generated teams movement by table, teams shown by number. */
function teamsPreview(tables: Tables): MovementByTable[] {
  return tables.tables.map((table) => ({
    tableNumber: table.table,
    rounds: table.rounds.map((round) => ({
      roundNumber: round.round,
      ns: `${parseInt(round.participants.nsId, 10)}`,
      ew: `${parseInt(round.participants.ewId, 10)}`,
      boardStart: Math.min(...round.boards),
      boardEnd: Math.max(...round.boards),
    })),
  }));
}
