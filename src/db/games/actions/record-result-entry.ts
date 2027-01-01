import "server-only";

import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/games";
import { boards } from "@/db/games/tables/boards";
import { boardSubmissions } from "@/db/games/tables/submissions";
import { awaitingPlayersWhere } from "@/db/games/actions/set-board-result";
import { reconcileSubmissions, type Reconciliation } from "@/modules/play-flow";
import type { BoardOutcome } from "@/model/score";
import type { Card } from "@/model/common";

/** One pair's result entry for a board at its table. */
export interface ResultEntry {
  section: string;
  roundNumber: number;
  tableNumber: number;
  boardNumber: number;
  /** The side the pair plays this board from. */
  side: "NS" | "EW";
  result: BoardOutcome;
  lead: Card | null;
}

/**
 * What happened to an entry:
 *
 * - `closed`: the board no longer takes entries (the players' result is in,
 *   or the director has ruled). Nothing was stored.
 * - `pending`: the entry is stored; the other pair has not entered yet.
 * - `mismatch`: both pairs have entered and disagree. Both entries stay, so
 *   each pair can enter again.
 * - `confirmed`: both pairs agree. The result is on the board and the table's
 *   entries for the round are cleared.
 */
export type EntryOutcome =
  | { status: "closed" }
  | Exclude<Reconciliation, { status: "confirmed" }>
  | Extract<Reconciliation, { status: "confirmed" }>;

/**
 * Store a pair's result entry and, when both pairs' entries agree, record the
 * board's result: all in ONE transaction.
 *
 * The transaction is what makes two devices safe to enter at once. Whatever
 * order the two entries arrive in, and whatever a director does in between,
 * each entry sees the board and the other entry as they were committed: the
 * first of two agreeing entries finds one entry (`pending`), the second finds
 * both and confirms, and an entry for a board the director has settled is
 * refused (`closed`) rather than stored. The result is written exactly once.
 *
 * Call it, then notify devices, only after it returns: everything it reports
 * is committed.
 *
 * The dual-side rule itself (which entries agree) is `reconcileSubmissions`.
 */
export async function recordResultEntry(
  db: Db,
  entry: ResultEntry,
): Promise<EntryOutcome> {
  const table = {
    section: entry.section,
    roundNumber: entry.roundNumber,
    tableNumber: entry.tableNumber,
  };
  const sameTable = and(
    eq(boardSubmissions.section, table.section),
    eq(boardSubmissions.roundNumber, table.roundNumber),
    eq(boardSubmissions.tableNumber, table.tableNumber),
  );

  // better-sqlite3 runs a transaction synchronously: nothing else can read or
  // write this database until it returns.
  return db.transaction((tx): EntryOutcome => {
    const open = tx
      .select({ ns: boards.ns })
      .from(boards)
      .where(awaitingPlayersWhere(entry))
      .get();
    if (!open) return { status: "closed" };

    tx.insert(boardSubmissions)
      .values({ ...table, ...pick(entry) })
      .onConflictDoUpdate({
        target: [
          boardSubmissions.section,
          boardSubmissions.roundNumber,
          boardSubmissions.tableNumber,
          boardSubmissions.side,
        ],
        set: pick(entry),
      })
      .run();

    const outcome = reconcileSubmissions(
      tx.select().from(boardSubmissions).where(sameTable).all(),
    );
    if (outcome.status !== "confirmed") return outcome;

    // Both agree, so they agree on the board too: it is the entry's board,
    // which the check above found open.
    tx.update(boards)
      .set({
        confirmedResult: outcome.result,
        confirmedLead: outcome.lead,
        status: "CONFIRMED",
      })
      .where(awaitingPlayersWhere(entry))
      .run();
    tx.delete(boardSubmissions).where(sameTable).run();
    return outcome;
  });
}

/** The fields of an entry that a stored entry holds (besides where it is). */
function pick(entry: ResultEntry) {
  return {
    side: entry.side,
    boardNumber: entry.boardNumber,
    result: entry.result,
    lead: entry.lead,
  };
}
