import type { AbsentPair } from "@/db/games/queries/find-absent-pairs";
import type { RosterEntry } from "@/db/games/queries/find-game-roster";

/** One section's worth of roster entries. */
export interface SectionGroup {
  section: string;
  entries: RosterEntry[];
}

/**
 * The section letter of a section-qualified seat ("A1NS" → "A"): the leading
 * run of non-digit characters. Seats are always section-prefixed, so this is
 * total; a malformed seat falls back to the whole string.
 */
export function sectionOf(seat: string): string {
  return seat.match(/^[^0-9]+/)?.[0] ?? seat;
}

/**
 * A sort key for a seat within its section: table NUMBER first, then the
 * direction with NS before EW, so a section reads 1NS, 1EW, 2NS, 2EW … rather
 * than lexically (which would put "10NS" before "2NS", and "EW" before "NS").
 * Returns [tableNumber, directionRank]; compared tuple-wise.
 */
function seatSortKey(seat: string): [number, number] {
  const rest = seat.replace(/^[^0-9]+/, ""); // drop the section letter(s)
  const digits = rest.match(/^\d+/)?.[0] ?? "";
  const table = digits ? Number(digits) : Number.MAX_SAFE_INTEGER;
  const direction = rest.slice(digits.length);
  const directionRank = direction === "NS" ? 0 : direction === "EW" ? 1 : 2;
  return [table, directionRank];
}

/**
 * Group roster entries by their seat's section, ordering the groups by section
 * letter and the seats WITHIN each group by seat (table number then direction).
 * The roster arrives sorted attention-first, which reads as scrambled once the
 * seats are shown as per-seat containers, so we re-sort to natural seat order
 * here. (Any status-based emphasis is carried by the per-row badge, not the
 * order.)
 */
export function groupBySection(roster: RosterEntry[]): SectionGroup[] {
  const bySection = new Map<string, RosterEntry[]>();
  for (const entry of roster) {
    const key = sectionOf(entry.seat);
    const list = bySection.get(key);
    if (list) {
      list.push(entry);
    } else {
      bySection.set(key, [entry]);
    }
  }
  return [...bySection.entries()]
    .map(([section, entries]) => ({
      section,
      entries: [...entries].sort((a, b) => {
        const [ta, da] = seatSortKey(a.anchorId ?? a.seat);
        const [tb, db] = seatSortKey(b.anchorId ?? b.seat);
        return ta - tb || da - db;
      }),
    }))
    .sort((a, b) => a.section.localeCompare(b.section));
}

/**
 * The within-section label of a pair ("A1NS" → "1NS"), shown as its seat
 * container's heading. Once the game has started a pair is identified by its
 * movement id (its anchor), not the seat it started at; the two differ for a
 * Howell, a one-winner Mitchell or a Swiss event.
 */
export function seatLabel(entry: RosterEntry): string {
  const id = entry.anchorId ?? entry.seat;
  return id.replace(/^[^0-9]+/, "") || id;
}

/** "N board(s)". */
export function boardCountLabel(count: number): string {
  return `${count} ${count === 1 ? "board" : "boards"}`;
}

/** "Arrived in round 3 — 4 boards missed" etc. */
export function absenceSummary(row: AbsentPair): string {
  const boards = boardCountLabel(row.missedBoards);
  switch (row.kind) {
    case "LATE":
      return `Arrived in round ${row.round} — ${boards} missed`;
    case "WITHDRAWN":
      return `Withdrew in round ${row.round} — ${boards} not played`;
    case "EMPTY":
      return `Not arrived yet — ${boards} unplayed`;
  }
}

/** A one-line summary of what a non-active status means, for the collapsed row. */
export function statusDetail(
  entry: RosterEntry,
  isSwiss: boolean,
): string | null {
  // The "N boards missed" summary counts pre-scheduled boards, which a Swiss
  // pair (drawn round by round) doesn't have.
  if (entry.absence && !isSwiss) return absenceSummary(entry.absence);
  if (entry.status === "SUBSTITUTED")
    return "A pair took over part-way through";
  if (entry.status === "WITHOUT_STANDING") return "Plays but is not ranked";
  return null;
}
