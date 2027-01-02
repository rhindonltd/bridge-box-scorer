import { z } from "zod";
import {
  stationaryPairsForRound,
  toggleStationaryPair,
  swissSpecSchema,
  type SwissMovementSpec,
  type SwissPairsOddRound,
} from "./swiss-pairs-spec";
import {
  swissTeamsSpecSchema,
  type SwissTeamsMovementSpec,
  type SwissTeamsOddRound,
} from "./swiss-teams-spec";
import {
  americanWhistTeamsSpecSchema,
  circulationTeamsSpecSchema,
  headToHeadTeamsSpecSchema,
  isAmericanWhistTeamCount,
  isStaggerTeamCount,
  isThurnerTeamCount,
  roundsToMeetEveryTeam,
  staggerTeamsSpecSchema,
  thurnerTeamsSpecSchema,
} from "./fixed-teams-specs";
export {
  isAmericanWhistTeamCount,
  isStaggerTeamCount,
  isThurnerTeamCount,
  roundsToMeetEveryTeam,
  stationaryPairsForRound,
  toggleStationaryPair,
  type SwissMovementSpec,
  type SwissPairsOddRound,
  type SwissTeamsMovementSpec,
  type SwissTeamsOddRound,
};

/**
 * The movement a director has chosen for a game, persisted on the game-index
 * `games` row as opaque JSON text and only materialized into boards/assignments
 * when the game is started.
 *
 * Variants:
 * - SPEC: a hard-coded movement from the movements database, keyed by numeric id
 *   plus the boards-per-round chosen for it (the stored spec keeps only board-set
 *   indices, so board numbers are computed at materialize time).
 * - MITCHELL: a generated Mitchell movement, described by its spec so it can be
 *   regenerated at start time.
 * - SWISS: a Swiss Pairs movement. Unlike the other two, its schedule is NOT
 *   known up front: only round 1 (a purely positional pairing) is materialized
 *   at start, and each later round is drawn live by the director from current
 *   standings. The selection therefore carries only the setup parameters
 *   (tables, total rounds, boards-per-round); no per-round layout is stored.
 * - SWISS_TEAMS: a Swiss Teams movement. A team is the two pairs seated at one
 *   home table. Like SWISS, its schedule is drawn live: round 1 is a random
 *   team pairing and later rounds are drawn from standings. Each team's NS pair
 *   stays at its home table while its other pair moves to the opponent's home
 *   table (open/closed room), so a match spans two tables playing the same
 *   boards. The selection carries only the setup parameters (team count, total
 *   rounds, boards-per-round); no per-round layout is stored. The team count
 *   must be even (three-way "triple" handling is not yet supported).
 * - AMERICAN_WHIST_TEAMS: the American Whist teams movement for an odd number
 *   of teams (East/West pairs move down two tables, boards down one each
 *   round). Its whole schedule is fixed, so it is materialized at start; the
 *   selection stores only the team count and boards-per-round, and the
 *   schedule is regenerated from them.
 * - CIRCULATION_TEAMS: the Circulation teams movement for exactly 4 teams:
 *   three rounds, each a match between two pairs of teams, with the round's
 *   boards circulating round all four tables. Fixed, so materialized at start;
 *   the selection stores only the boards per round.
 * - THURNER_TEAMS: the Thurner teams movement for an even number of teams
 *   (a circuit of teams − 1 tables plus a satellite table that shares its
 *   boards). Fixed, so materialized at start; the selection stores only the
 *   team count and boards per round.
 * - STAGGER_TEAMS: the Stagger teams movement for an even number of teams
 *   (two stanzas on their own boards, each pair of tables sharing a set).
 *   Fixed, so materialized at start; the selection stores only the team count
 *   and boards per round.
 * - HEAD_TO_HEAD_TEAMS: two teams playing one match in two stanzas, team 2's
 *   pairs swapping tables and directions for the second. Fixed, so
 *   materialized at start; the selection stores only the boards per stanza.
 * - TEAMS_SPEC: a stored teams movement from the teams library.
 */

const mitchellSpecSchema = z.object({
  tables: z.number().int().positive(),
  rounds: z.number().int().positive(),
  boardsPerRound: z.number().int().positive(),
  arrowSwitchRounds: z.number().int().nonnegative().optional(),
  // Mutually-exclusive Mitchell variant flags; at most one should be set. When
  // none is set a Standard Mitchell is regenerated at rehydration.
  skip: z.boolean().optional(),
  shareAndRelay: z.boolean().optional(),
  hesitation: z.boolean().optional(),
  web: z.boolean().optional(),
  americanWhist: z.boolean().optional(),
});

/** Whether two pair-id lists hold the same ids, in any order. */
const sameIds = (a: readonly number[], b: readonly number[]) =>
  JSON.stringify([...a].sort((m, n) => m - n)) ===
  JSON.stringify([...b].sort((m, n) => m - n));

/**
 * Carry the stationary history forward when a Swiss Pairs movement is saved.
 *
 * `highestDrawnRound` is the highest round already committed (0 before play).
 * If the stationary list is being changed once rounds exist, the list that
 * applied up to and including that round is recorded, so those rounds keep the
 * list they were drawn under and only later draws use the new one. Changing it
 * again before the next draw keeps the FIRST recorded list (that is the one the
 * drawn rounds really used). Before any round is drawn nothing is recorded.
 *
 * The history is always taken from `previous` — whatever `next` carries is
 * ignored — so a client re-sending an old spec cannot rewrite or drop it.
 */
export function withStationaryHistory(
  previous: SelectedMovement | null,
  next: SelectedMovement,
  highestDrawnRound: number,
): SelectedMovement {
  if (next.source !== "SWISS") return next;
  const earlier =
    previous?.source === "SWISS"
      ? [...(previous.swiss.stationaryEarlier ?? [])]
      : [];
  if (previous?.source === "SWISS" && highestDrawnRound >= 1) {
    const before = previous.swiss.stationaryPairs ?? [];
    const after = next.swiss.stationaryPairs ?? [];
    if (
      !sameIds(before, after) &&
      !earlier.some((e) => e.throughRound === highestDrawnRound)
    ) {
      earlier.push({ throughRound: highestDrawnRound, pairs: [...before] });
    }
  }
  const { stationaryEarlier: _dropped, ...rest } = next.swiss;
  return {
    source: "SWISS",
    swiss: earlier.length > 0 ? { ...rest, stationaryEarlier: earlier } : rest,
  };
}

export const selectedMovementSchema = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("SPEC"),
    specId: z.number().int().positive(),
    // Boards played per round when this spec is materialized. Required: the
    // stored spec only carries board-set indices, so board numbers cannot be
    // derived without it.
    boardsPerRound: z.number().int().positive(),
  }),
  z.object({
    // A stored teams movement from the teams library (movements.db), used by
    // a plain Teams game. A separate source from SPEC because the two
    // libraries have their own ids.
    source: z.literal("TEAMS_SPEC"),
    specId: z.number().int().positive(),
    boardsPerRound: z.number().int().positive(),
  }),
  z.object({
    source: z.literal("MITCHELL"),
    mitchell: mitchellSpecSchema,
  }),
  z.object({
    source: z.literal("SWISS"),
    swiss: swissSpecSchema,
  }),
  z.object({
    source: z.literal("SWISS_TEAMS"),
    swissTeams: swissTeamsSpecSchema,
  }),
  z.object({
    source: z.literal("AMERICAN_WHIST_TEAMS"),
    americanWhistTeams: americanWhistTeamsSpecSchema,
  }),
  z.object({
    source: z.literal("CIRCULATION_TEAMS"),
    circulationTeams: circulationTeamsSpecSchema,
  }),
  z.object({
    source: z.literal("THURNER_TEAMS"),
    thurnerTeams: thurnerTeamsSpecSchema,
  }),
  z.object({
    source: z.literal("STAGGER_TEAMS"),
    staggerTeams: staggerTeamsSpecSchema,
  }),
  z.object({
    source: z.literal("HEAD_TO_HEAD_TEAMS"),
    headToHeadTeams: headToHeadTeamsSpecSchema,
  }),
]);

export type SelectedMovement = z.infer<typeof selectedMovementSchema>;

/**
 * Serialize a SelectedMovement to the JSON text stored in the DB column.
 */
export function serializeSelectedMovement(selected: SelectedMovement): string {
  return JSON.stringify(selected);
}

/**
 * The number of rounds a movement is configured to run. For the three movements
 * that carry an explicit `rounds` in their spec (MITCHELL, SWISS, SWISS_TEAMS)
 * that value is authoritative; an American Whist, Thurner or Stagger plays
 * teams − 1 rounds, a Circulation 3 and a head-to-head 2. A SPEC (movement-library)
 * selection does not carry a round count in the stored selection — its schedule
 * is defined by the referenced spec and is fully materialized at start — so
 * null is returned and callers fall back to the materialized round count.
 *
 * Used to tell "all drawn rounds are done but more are expected" (Swiss, before
 * the director draws the next round) apart from "the event is genuinely over".
 */
export function expectedRounds(
  selected: SelectedMovement | null,
): number | null {
  if (!selected) return null;
  switch (selected.source) {
    case "MITCHELL":
      return selected.mitchell.rounds;
    case "SWISS":
      return selected.swiss.rounds;
    case "SWISS_TEAMS":
      return selected.swissTeams.rounds;
    case "AMERICAN_WHIST_TEAMS":
      return roundsToMeetEveryTeam(selected.americanWhistTeams.teams);
    case "CIRCULATION_TEAMS":
      return 3;
    case "THURNER_TEAMS":
      return roundsToMeetEveryTeam(selected.thurnerTeams.teams);
    case "STAGGER_TEAMS":
      return roundsToMeetEveryTeam(selected.staggerTeams.teams);
    case "HEAD_TO_HEAD_TEAMS":
      return 2;
    case "SPEC":
    case "TEAMS_SPEC":
      return null;
  }
}

/**
 * The boards-per-round a movement is configured for, or null when unknown. This
 * sizes the EBU §3.3.9 teams void split (AVE+/AVE− over ⌈N/2⌉ boards): without
 * it the void falls back to the flat §3.3.6.1 40%.
 *
 * `boardsPerRound` lives at the TOP level only for a SPEC selection; every
 * other source nests it inside its own spec object, so a plain
 * `"boardsPerRound" in movement` check silently misses the teams movements —
 * exactly where the void split needs it. This reads the right nested field per
 * source.
 */
export function boardsPerRoundOf(
  selected: SelectedMovement | null,
): number | null {
  if (!selected) return null;
  switch (selected.source) {
    case "MITCHELL":
      return selected.mitchell.boardsPerRound;
    case "SWISS":
      return selected.swiss.boardsPerRound;
    case "SWISS_TEAMS":
      return selected.swissTeams.boardsPerRound;
    case "AMERICAN_WHIST_TEAMS":
      return selected.americanWhistTeams.boardsPerRound;
    case "CIRCULATION_TEAMS":
      return selected.circulationTeams.boardsPerRound;
    case "THURNER_TEAMS":
      return selected.thurnerTeams.boardsPerRound;
    case "STAGGER_TEAMS":
      return selected.staggerTeams.boardsPerRound;
    case "HEAD_TO_HEAD_TEAMS":
      return selected.headToHeadTeams.boardsPerRound;
    case "SPEC":
    case "TEAMS_SPEC":
      return selected.boardsPerRound;
  }
}

/**
 * The values that define a movement's round structure, with absent optional
 * fields replaced by their defaults (no arrow switch, flags off, a bye for an
 * odd field, no per-round plan). Two selections with the same identity lay out
 * the same rounds.
 *
 * A Swiss Pairs selection's stationary pairs are deliberately left out: they
 * don't change the round structure the timer is derived from, so marking a
 * pair stationary (even mid-event) must not count as a new movement and wipe a
 * running timer.
 */
function movementIdentity(m: SelectedMovement): unknown[] {
  switch (m.source) {
    case "SPEC":
    case "TEAMS_SPEC":
      return [m.source, m.specId, m.boardsPerRound];
    case "MITCHELL": {
      const x = m.mitchell;
      return [
        m.source,
        x.tables,
        x.rounds,
        x.boardsPerRound,
        x.arrowSwitchRounds ?? 0,
        !!x.skip,
        !!x.shareAndRelay,
        !!x.hesitation,
        !!x.web,
        !!x.americanWhist,
      ];
    }
    case "SWISS": {
      const x = m.swiss;
      return [
        m.source,
        x.tables,
        x.rounds,
        x.boardsPerRound,
        x.oddHandling ?? "BYE",
        x.oddRoundPlan ?? null,
      ];
    }
    case "SWISS_TEAMS": {
      const x = m.swissTeams;
      return [
        m.source,
        x.teams,
        x.rounds,
        x.boardsPerRound,
        x.oddHandling ?? "BYE",
        x.oddRoundPlan ?? null,
      ];
    }
    case "AMERICAN_WHIST_TEAMS":
      return [
        m.source,
        m.americanWhistTeams.teams,
        m.americanWhistTeams.boardsPerRound,
      ];
    case "CIRCULATION_TEAMS":
      return [m.source, m.circulationTeams.boardsPerRound];
    case "THURNER_TEAMS":
      return [m.source, m.thurnerTeams.teams, m.thurnerTeams.boardsPerRound];
    case "STAGGER_TEAMS":
      return [m.source, m.staggerTeams.teams, m.staggerTeams.boardsPerRound];
    case "HEAD_TO_HEAD_TEAMS":
      return [m.source, m.headToHeadTeams.boardsPerRound];
  }
}

/**
 * The new round count when a Swiss (Pairs or Teams) selection changes only its
 * number of rounds, or null for any other change (or none). Every other value
 * that shapes a round stays the same, so each round already drawn keeps its
 * meaning: the section's timer is kept and told the new count instead of being
 * cleared.
 */
export function swissRoundCountChange(
  previous: SelectedMovement | null,
  next: SelectedMovement | null,
): number | null {
  if (!previous || !next || previous.source !== next.source) return null;
  const rounds = (m: SelectedMovement) =>
    m.source === "SWISS"
      ? m.swiss.rounds
      : m.source === "SWISS_TEAMS"
        ? m.swissTeams.rounds
        : null;
  const before = rounds(previous);
  const after = rounds(next);
  if (before === null || after === null || before === after) return null;
  const sameOtherwise =
    JSON.stringify(
      movementIdentity(previous).map((v, i) => (i === 2 ? 0 : v)),
    ) ===
    JSON.stringify(movementIdentity(next).map((v, i) => (i === 2 ? 0 : v)));
  return sameOtherwise ? after : null;
}

/**
 * Whether two (possibly null) selected movements lay out the same rounds (see
 * {@link movementIdentity}). Used to decide whether a selection actually
 * changed, so a no-op re-selection doesn't clear the section's timer. Two
 * nulls are equal; a null and a movement are not.
 */
export function selectedMovementsEqual(
  a: SelectedMovement | null,
  b: SelectedMovement | null,
): boolean {
  if (a === null || b === null) return a === b;
  return (
    JSON.stringify(movementIdentity(a)) === JSON.stringify(movementIdentity(b))
  );
}

/**
 * Parse the DB column value into a typed SelectedMovement. Returns null for
 * null/empty/invalid input so callers always get a well-typed result and a
 * corrupt/legacy value never throws at the boundary.
 */
export function parseSelectedMovement(
  value: string | null | undefined,
): SelectedMovement | null {
  if (!value) {
    return null;
  }

  try {
    const parsed = selectedMovementSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
