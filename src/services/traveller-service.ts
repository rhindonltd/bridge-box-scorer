import "server-only";

import { Db } from "@/db/games";
import {
  findBoardCopies,
  findBoardsByNumbers,
  findTeamTravellerRows,
} from "@/db/games/queries/boards";
import { findTeamsMatchesByIds } from "@/db/games/queries/matches";
import { buildPerBoardPlayerLookup } from "@/db/games/queries/assignment-players";
import { findTeams } from "@/db/games/queries/find-teams";
import { teamRoomsImps } from "@/modules/scoring";
import { parseSeat } from "@/model/participants";
import type { TeamTravellerMatch } from "@/model/participants";
import { readAbsences } from "@/db/games/queries/absences";
import { ruledBoardInstances } from "@/modules/rulings";
import type { RuledInstance } from "@/model/ruled-event";

/**
 * A board's traveller instances (every table's line for that board number),
 * with the rulings applied (`ruledBoardInstances`) and each pair's names.
 *
 * By default the rows of EVERY section are returned, so the traveller pools
 * the whole field. Pass `section` to restrict to one section's rows — used by
 * the player Scorecard when sections are ranked separately, so each board is
 * scored against that section's field only.
 */
export async function getBoardInstances(
  db: Db,
  boardNumber: number,
  options: { section?: string } = {},
) {
  const { section } = options;
  const rows = await findBoardCopies(db, boardNumber, section);
  const instances = ruledBoardInstances(rows, await readAbsences(db));

  // Resolve names PER BOARD (keyed by the board id on `b.ns`/`b.ew`, matching
  // the seat/anchor id), so a §2.4.7 handover seat shows the stand-in's names on
  // the boards it played and the real pair's names on theirs — not one pair for
  // the whole seat. For every ordinary (single-occupancy) seat this is the same
  // pair on every board.
  const resolvePair = await buildPerBoardPlayerLookup(db);
  const nameOf = (boardId: string, boardNumber: number): string | null => {
    const pair = resolvePair(boardId, boardNumber);
    if (!pair) return null;
    return `${pair.player1.firstName} ${pair.player1.lastName} & ${pair.player2.firstName} ${pair.player2.lastName}`;
  };

  return instances.map((b) => ({
    section: b.section,
    roundNumber: b.roundNumber,
    tableNumber: b.tableNumber,
    boardNumber: b.boardNumber,
    participants: {
      type: "PAIRS" as const,
      ns: b.ns,
      ew: b.ew,
      nsNames: nameOf(b.ns, b.boardNumber),
      ewNames: nameOf(b.ew, b.boardNumber),
    },
    currentResult: b.currentResult,
    status: b.status,
    // Lets the director's traveller offer "Mark played reversed" / "Clear".
    seatsSwapped: b.seatsSwapped,
  }));
}

/**
 * The ruled instances of several boards at once, grouped by board number: the
 * same rows, in the same order, that {@link getBoardInstances} returns for each
 * board, but read in one pass and without resolving player names. For callers
 * that need only who played whom and the result (the player Scorecard), so their
 * cost does not grow with the number of boards.
 *
 * A board with no rows has no entry. `section` restricts to one section's rows,
 * as for {@link getBoardInstances}.
 */
export async function getRuledInstancesByBoard(
  db: Db,
  boardNumbers: readonly number[],
  options: { section?: string } = {},
): Promise<Map<number, RuledInstance[]>> {
  const rows = await findBoardsByNumbers(db, boardNumbers, options.section);
  const instances = ruledBoardInstances(rows, await readAbsences(db));

  const byBoard = new Map<number, RuledInstance[]>();
  for (const instance of instances) {
    const group = byBoard.get(instance.boardNumber);
    if (group) group.push(instance);
    else byBoard.set(instance.boardNumber, [instance]);
  }
  return byBoard;
}

/**
 * Build the team-match framing for a single board (Swiss Teams / Teams Round
 * Robin), so the director traveller can present the flat per-table rows as
 * team-vs-team cards.
 *
 * Reads the board's TEAMS / TRIPLE {@link matches} rows directly — the match
 * table is authoritative for "which two teams met over this board" — rather
 * than re-inferring the pairing from the board seatings. Each such match is one
 * head-to-head comparison (an ordinary encounter, or one of a triple's three),
 * `home`/`opponent` naming the two teams as their stable home-NS seat ids. Team
 * names come from {@link findTeams} (keyed by that id), matching the
 * leaderboard. The per-board net IMP margin (home team's perspective) is
 * computed from the two rooms' scores on this board.
 *
 * Returns an empty array when the board belongs to no teams match (e.g. a pairs
 * game, or a board not yet materialized), so callers can treat "no framing" as
 * "render as plain rows".
 */
export async function buildTeamTravellerMatches(
  db: Db,
  boardNumber: number,
): Promise<TeamTravellerMatch[]> {
  // The board's rows (any room), used both to find the match ids this board
  // belongs to and to read each room's score for the margin.
  const rows = await findTeamTravellerRows(db, boardNumber);

  if (rows.length === 0) return [];

  // The teams-scored matches this board belongs to (one head-to-head each).
  const matchIds = [...new Set(rows.map((r) => r.matchId))];
  const matchRows = await findTeamsMatchesByIds(db, matchIds);

  if (matchRows.length === 0) return [];

  const teams = await findTeams(db);
  const nameById = new Map(teams.map((t) => [t.id, t.name]));
  const nameFor = (teamId: string) => nameById.get(teamId) ?? teamId;

  const result: TeamTravellerMatch[] = [];
  for (const m of matchRows) {
    // A teams/triple match always has both participants (opponent non-null).
    /* v8 ignore next -- unreachable: the query filters to TEAMS/TRIPLE kinds, which always carry an opponent (only BYE has none) */
    if (m.opponent == null) continue;
    const homeTable = parseSeat(m.home).tableNumber;
    const oppTable = parseSeat(m.opponent).tableNumber;

    // Net IMP margin from the home (primary) team's perspective, comparing
    // the rooms whose recorded NS seat is each team; null until both rooms
    // have a comparable scored result on this board.
    const margin = teamRoomsImps(
      rows.find((r) => r.ns === m.home),
      rows.find((r) => r.ns === m.opponent),
    );

    result.push({
      section: m.section,
      tables: [homeTable, oppTable],
      teams: [
        { table: homeTable, id: m.home, name: nameFor(m.home) },
        { table: oppTable, id: m.opponent, name: nameFor(m.opponent) },
      ],
      margin,
    });
  }

  // Stable order: by section, then home table, then opponent table (home is
  // always the lower-id team of the comparison).
  return result.sort(
    (a, b) =>
      a.section.localeCompare(b.section) ||
      a.tables[0] - b.tables[0] ||
      a.tables[1] - b.tables[1],
  );
}
