import "server-only";

import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/modules/movement-catalog/storage/db";
import {
  pairmovementspec,
  pairmovementtablespec,
  pairmovementroundspec,
  teammovementspec,
  teammovementtablespec,
  teammovementroundspec,
} from "@/modules/movement-catalog/storage/db/schema";
import { generatePairsMovements } from "@/modules/movement-catalog/storage/pairs-movements";
import { generateTeamsMovements } from "@/modules/movement-catalog/storage/teams-movements";
import {
  boardSetFor,
  MovementFileEntry,
} from "@/modules/movement-catalog/shared";

type CatalogDb = Awaited<ReturnType<typeof getDb>>;
type CatalogTx = Parameters<Parameters<CatalogDb["transaction"]>[0]>[0];

/** The spec, table and round tables of one family (pairs or teams). */
type Family = {
  spec: typeof pairmovementspec | typeof teammovementspec;
  table: typeof pairmovementtablespec | typeof teammovementtablespec;
  round: typeof pairmovementroundspec | typeof teammovementroundspec;
};

const PAIRS: Family = {
  spec: pairmovementspec,
  table: pairmovementtablespec,
  round: pairmovementroundspec,
};
const TEAMS: Family = {
  spec: teammovementspec,
  table: teammovementtablespec,
  round: teammovementroundspec,
};

/**
 * Idempotent refresh of the movement catalogue in movements.db, from the
 * committed source files (PSMovements.txt / TSMovements.txt).
 *
 * A movement keeps its id across refreshes. A section that chose a stored
 * movement saves its id (`specId` in `SelectedMovement`), so renumbering the
 * catalogue would leave that section pointing at nothing ("Unknown
 * movement"). Each movement is therefore matched to its existing row by
 * {@link movementKey} and updated in place; a movement new to the files is
 * inserted, and one no longer in them is deleted. Table and round rows are
 * only ever read through their movement, so they are rebuilt every time.
 *
 * Everything runs in one transaction, so a failure part-way leaves the
 * previous catalogue as it was. Re-running never duplicates rows.
 *
 * Returns the number of pair and team movement specs written so callers (the
 * CLI) can log it.
 */
export async function refreshCatalog(): Promise<{
  pairs: number;
  teams: number;
}> {
  const db = await getDb();
  const pairMovements = generatePairsMovements();
  const teamMovements = generateTeamsMovements();

  // better-sqlite3 transactions are synchronous; the callback must not return
  // a promise, so every statement inside uses drizzle's synchronous API.
  db.transaction((tx) => {
    refreshFamily(tx, PAIRS, pairMovements, (m) => ({
      missingPair: m.missingParticipant ?? null,
    }));
    refreshFamily(tx, TEAMS, teamMovements, () => ({}));
  });

  return { pairs: pairMovements.length, teams: teamMovements.length };
}

/**
 * The key that identifies a movement across refreshes: its name, table count
 * and round count, plus its position among movements sharing those (the
 * teams library lists one movement twice). Positions follow file order for
 * new movements and id order for stored ones, which agree because movements
 * are inserted in file order.
 */
function movementKey(
  m: { name: string; tables: number; rounds: number },
  seen: Map<string, number>,
): string {
  const base = `${m.name}|${m.tables}|${m.rounds}`;
  const n = seen.get(base) ?? 0;
  seen.set(base, n + 1);
  return `${base}#${n}`;
}

function refreshFamily(
  tx: CatalogTx,
  family: Family,
  movements: MovementFileEntry[],
  extraColumns: (m: MovementFileEntry) => { missingPair?: number | null },
) {
  const { spec, table, round } = family;

  // Existing movements by key, in id order.
  const existingSeen = new Map<string, number>();
  const existing = new Map<string, number>();
  for (const row of tx
    .select({
      id: spec.id,
      name: spec.name,
      tables: spec.tables,
      rounds: spec.rounds,
    })
    .from(spec)
    .orderBy(spec.id)
    .all()) {
    existing.set(movementKey(row, existingSeen), row.id);
  }

  // Children first (foreign keys): they are rebuilt below.
  tx.delete(round).run();
  tx.delete(table).run();

  const kept = new Set<number>();
  const seen = new Map<string, number>();
  for (const movement of movements) {
    const values = {
      name: movement.name,
      type: movement.type.toString(),
      tables: movement.tables,
      boards: movement.boards,
      boardsPerRound: movement.boardsPerRound,
      rounds: movement.rounds,
      ...extraColumns(movement),
    };
    let movementId = existing.get(movementKey(movement, seen));
    if (movementId === undefined) {
      movementId = tx
        .insert(spec)
        .values(values)
        .returning({ id: spec.id })
        .get().id;
    } else {
      tx.update(spec).set(values).where(eq(spec.id, movementId)).run();
    }
    kept.add(movementId);

    // One insert for the movement's tables and one for all its rounds: the
    // catalogue has about 70,000 of these rows, and a statement per row makes
    // the refresh several times slower. Every movement in the files has at
    // least one table and round; an empty one would make the insert throw and
    // the transaction keep the previous catalogue.
    const tableIds = tx
      .insert(table)
      .values(
        movement.tableData.map((t) => ({ movementId, tableNumber: t.table })),
      )
      .returning({ id: table.id })
      .all()
      .map((row) => row.id)
      // RETURNING order is unspecified; AUTOINCREMENT ids rise in insert
      // order, so sorting lines them up with `tableData`.
      .sort((a, b) => a - b);
    const rounds = movement.tableData.flatMap((t, i) =>
      t.rounds.map((r, idx) => ({
        tableId: tableIds[i],
        roundNumber: idx + 1,
        ns: r.participants.nsId,
        ew: r.participants.ewId,
        boardSet: boardSetFor(r.boards[0], movement.boardsPerRound),
      })),
    );
    tx.insert(round).values(rounds).run();
  }

  // Movements no longer in the source files.
  const removed = [...existing.values()].filter((id) => !kept.has(id));
  if (removed.length > 0) {
    tx.delete(spec).where(inArray(spec.id, removed)).run();
  }
}
