import type { SelectedMovement } from "@/model/selected-movement";
import type { GameType, GameFormat, ScoringType } from "@/model/game-types";

/**
 * The named games the e2e seeder can build (`--scoring`): each fixes the event
 * type, scoring and how its movement is laid out for the requested size.
 */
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

export interface FixtureSpec {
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
