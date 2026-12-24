import { AssignedPair, AssignedTeam, sectionOf } from "@/model/participants";
import type { WithdrawalRecord } from "@/model/standings";
import type { MatchRow, ResultRow } from "@/model/result-row";

/** The fields an event is ranked in: every section pooled, or one section. */

/** One field to rank: every section pooled, or a single section. */
export interface Field {
  /**
   * The field's name on travellers and match detail: the section letter, or
   * the combined label (the game id) when every section is pooled.
   */
  label: string;
  rows: ResultRow[];
  matches: MatchRow[];
  pairs: AssignedPair[];
  teams: AssignedTeam[];
  withdrawals: WithdrawalRecord[];
}

/** Group items by a key, keeping first-seen key order and item order. */
export function groupBy<T>(
  items: T[],
  keyOf: (item: T) => string,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) {
      group.push(item);
    } else {
      groups.set(key, [item]);
    }
  }
  return groups;
}

/**
 * Split the whole event into one field per section, in ascending letter order.
 * A section exists when it has board rows or seated pairs. Seats, withdrawers
 * and teams are section-qualified by seat (a team by its home NS seat, e.g.
 * "A1NS"), so each section sees only its own.
 */
export function sectionFields(event: Field): Field[] {
  const rows = groupBy(event.rows, (r) => r.section);
  const withdrawals = groupBy(event.withdrawals, (w) => sectionOf(w.seat));
  const matches = groupBy(event.matches, (m) => m.section);
  const pairs = groupBy(event.pairs, (p) => sectionOf(p.initialSeat));
  const teams = groupBy(event.teams, (t) => sectionOf(t.id));

  return Array.from(new Set([...rows.keys(), ...pairs.keys()]))
    .sort()
    .map((section) => ({
      label: section,
      rows: rows.get(section) ?? [],
      matches: matches.get(section) ?? [],
      pairs: pairs.get(section) ?? [],
      teams: teams.get(section) ?? [],
      withdrawals: withdrawals.get(section) ?? [],
    }));
}
