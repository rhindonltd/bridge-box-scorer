import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/games";
import { boards, type NewBoard } from "@/db/games/tables/boards";
import { matches, type NewMatch } from "@/db/games/tables/matches";
import { seatOccupancy } from "@/db/games/tables/seat-occupancy";
import type { PairSeat } from "@/model/participants";

/**
 * A board row before its match id is known. The row builder produces these
 * linked to their match by a transient `matchTempKey`; the insert layer
 * ({@link resolveMatchIds}) inserts the match rows first (learning their
 * autoincrement ids) and swaps the temp key for the real `matchId`.
 */
export type BoardDraft = Omit<NewBoard, "matchId"> & { matchTempKey: string };

/**
 * A match row before its id is known, tagged with the transient key the
 * board drafts reference it by.
 */
export type MatchDraft = NewMatch & { tempKey: string };

/**
 * The anchor-id a seat's `seat_occupancy` row should carry: `seat` is the
 * physical round-1 seat (`A1NS`) and `anchorId` is the id written to that seat's
 * `boards.ns`/`ew` (equal to the seat for direction-qualified movements, or a
 * bare/renumbered id for one-winner movements that number pairs rather than
 * seats). Produced by {@link buildSectionRows} from the round-1 layout so the
 * insert layer can stamp each occupancy — the occupancy was created at seating
 * time, before the movement (and hence the anchor id) was known.
 */
export interface SeatAnchor {
  seat: PairSeat;
  anchorId: string;
}

/**
 * Resolve each board draft's transient match key to its match's real
 * autoincrement id, by inserting each match row (via `insertMatch`, which
 * returns the new id) and swapping the key for the id. Returns fully-formed
 * board rows ready to insert. MUST run inside the same transaction as the board
 * insert so the boards' NOT NULL `matchId` FK always resolves.
 */
export function resolveMatchIds(
  matchRows: MatchDraft[],
  boardRows: BoardDraft[],
  insertMatch: (row: NewMatch) => number,
): NewBoard[] {
  const idByKey = new Map<string, number>();
  for (const draft of matchRows) {
    const { tempKey, ...row } = draft;
    idByKey.set(tempKey, insertMatch(row));
  }
  return boardRows.map((draft) => {
    const { matchTempKey, ...row } = draft;
    const matchId = idByKey.get(matchTempKey);
    if (matchId == null) {
      throw new Error(`No match row for board key ${matchTempKey}`);
    }
    return { ...row, matchId };
  });
}

/**
 * Insert a section's match drafts and board drafts into a single better-sqlite3
 * transaction. Shared by every materialiser (static pairs, Swiss pairs, teams)
 * so the match→board id resolution and transaction shape live in one place.
 * Match rows go in first (so their autoincrement ids exist), each board's
 * `matchId` is resolved from its transient key, then the boards are written.
 * (Seats are not written here — the `seat_occupancy` rows already exist; see
 * {@link buildSectionRows}.)
 */
export function insertSectionDrafts(
  db: Db,
  matchRows: MatchDraft[],
  boardRows: BoardDraft[],
  anchors: SeatAnchor[] = [],
): void {
  db.transaction((tx) => {
    const resolved = resolveMatchIds(matchRows, boardRows, (row) => {
      const info = tx.insert(matches).values(row).run();
      return Number(info.lastInsertRowid);
    });
    if (resolved.length > 0) {
      tx.insert(boards).values(resolved).run();
    }
    // Stamp each seated occupancy with the anchor id written to its board rows
    // (the id↔seat bridge the old `assignment` rows provided). A seat with no
    // occupancy yet (e.g. an expected-late empty seat) simply updates nothing.
    for (const { seat, anchorId } of anchors) {
      tx.update(seatOccupancy)
        .set({ anchorId })
        .where(eq(seatOccupancy.seat, seat))
        .run();
    }
  });
}
