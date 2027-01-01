import "server-only";
import { and, eq, inArray, max, or } from "drizzle-orm";
import type { Db } from "@/db/games";
import { boards, type Board } from "@/db/games/tables/boards";
import { matches } from "@/db/games/tables/matches";
import type { TeamMatchRow } from "@/modules/scoring";

/** Every board row in the game. */
export function findAllBoards(db: Db): Promise<Board[]> {
  return db.select().from(boards);
}

/** Every board row, or only one section's when `section` is given. */
export function findSectionBoards(db: Db, section?: string): Promise<Board[]> {
  return section
    ? db.select().from(boards).where(eq(boards.section, section))
    : db.select().from(boards);
}

/**
 * Every copy of one board number across the field, or only one section's
 * copies when `section` is given.
 */
export function findBoardCopies(
  db: Db,
  boardNumber: number,
  section?: string,
): Promise<Board[]> {
  return db
    .select()
    .from(boards)
    .where(
      section === undefined
        ? eq(boards.boardNumber, boardNumber)
        : and(eq(boards.boardNumber, boardNumber), eq(boards.section, section)),
    );
}

/**
 * Every copy of each of the given board numbers across the field (or only one
 * section's, when `section` is given), in one read. The same rows as calling
 * {@link findBoardCopies} once per board.
 */
export function findBoardsByNumbers(
  db: Db,
  boardNumbers: readonly number[],
  section?: string,
): Promise<Board[]> {
  if (boardNumbers.length === 0) return Promise.resolve([]);
  return db
    .select()
    .from(boards)
    .where(
      section === undefined
        ? inArray(boards.boardNumber, [...boardNumbers])
        : and(
            inArray(boards.boardNumber, [...boardNumbers]),
            eq(boards.section, section),
          ),
    );
}

/**
 * Every room's row for one board number, with the fields a teams traveller
 * reads: the score, the match it belongs to and whether the seats were swapped.
 */
export async function findTeamTravellerRows(
  db: Db,
  boardNumber: number,
): Promise<(TeamMatchRow & { matchId: number; seatsSwapped: boolean })[]> {
  return (await db
    .select({
      section: boards.section,
      roundNumber: boards.roundNumber,
      tableNumber: boards.tableNumber,
      boardNumber: boards.boardNumber,
      ns: boards.ns,
      ew: boards.ew,
      confirmedResult: boards.confirmedResult,
      directorOverrideResult: boards.directorOverrideResult,
      status: boards.status,
      matchId: boards.matchId,
      seatsSwapped: boards.seatsSwapped,
    })
    .from(boards)
    .where(eq(boards.boardNumber, boardNumber))) as (TeamMatchRow & {
    matchId: number;
    seatsSwapped: boolean;
  })[];
}

/** Every board row a pair plays, as North-South or East-West. */
export function findPairBoards(db: Db, pairId: string): Promise<Board[]> {
  return db
    .select()
    .from(boards)
    .where(or(eq(boards.ns, pairId), eq(boards.ew, pairId)));
}

/** How many rounds the game has: the highest round on any board, or 0. */
export async function countTotalRounds(db: Db): Promise<number> {
  const rows = await db
    .select({ roundNumber: boards.roundNumber })
    .from(boards);
  const roundNumbers = new Set(rows.map((b) => b.roundNumber));
  return roundNumbers.size > 0 ? Math.max(...roundNumbers) : 0;
}

/** Whether the game has any board rows yet, i.e. has been started. */
export async function hasAnyBoards(db: Db): Promise<boolean> {
  const rows = await db.select({ n: boards.boardNumber }).from(boards).limit(1);
  return rows.length > 0;
}

/** Whether a section already has board rows for a round. */
export async function hasBoardsInRound(
  db: Db,
  section: string,
  roundNumber: number,
): Promise<boolean> {
  const rows = await db
    .select({ n: boards.boardNumber })
    .from(boards)
    .where(
      and(eq(boards.section, section), eq(boards.roundNumber, roundNumber)),
    )
    .limit(1);
  return rows.length > 0;
}

/** The highest round with board rows in a section, or 0 when it has none. */
export async function highestRoundInSection(
  db: Db,
  section: string,
): Promise<number> {
  const [{ round }] = await db
    .select({ round: max(boards.roundNumber) })
    .from(boards)
    .where(eq(boards.section, section));
  return round ?? 0;
}

/**
 * A round's boards in a section, each with its status and the ruling on the
 * match it belongs to (a void or mismatch is ruled on the whole match).
 */
export function findRoundStatusesWithRulings(
  db: Db,
  section: string,
  roundNumber: number,
) {
  return db
    .select({ status: boards.status, ruling: matches.ruling })
    .from(boards)
    .innerJoin(matches, eq(boards.matchId, matches.id))
    .where(
      and(eq(boards.section, section), eq(boards.roundNumber, roundNumber)),
    );
}
