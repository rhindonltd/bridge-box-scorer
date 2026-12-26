import { useMemo } from "react";
import type { NamedSeating } from "@/model/swiss-seating";
import type { SwissPairId } from "@/modules/swiss";

type Player = { firstName: string; lastName: string } | null | undefined;

/** A pair's two players as separate "First Last" lines ("—" for a gap). */
function pairNames(player: Player, partner: Player): [string, string] {
  const one = player ? `${player.firstName} ${player.lastName}` : "—";
  const two = partner ? `${partner.firstName} ${partner.lastName}` : "—";
  return [one, two];
}

/** Looks up a pair's two name lines by stable pair id. */
export type PairNameLookup = (id: SwissPairId) => [string, string];

/**
 * Every pair's two name lines from the names the server resolved, by stable
 * pair id. A pair with no resolved names (an unseated guest) shows as
 * "Pair <id>".
 */
export function usePairNames(named: NamedSeating): PairNameLookup {
  const byPairId = useMemo(() => {
    const lines = new Map<SwissPairId, [string, string]>();
    for (const t of named.tables) {
      lines.set(t.nsPairId, pairNames(t.players.N, t.players.S));
      lines.set(t.ewPairId, pairNames(t.players.E, t.players.W));
    }
    if (named.bye) {
      lines.set(
        named.bye.pairId,
        pairNames(named.bye.players.player1, named.bye.players.player2),
      );
    }
    if (named.halfMatch) {
      for (const p of [
        named.halfMatch.anchor,
        named.halfMatch.halfOneOpponent,
        named.halfMatch.halfTwoOpponent,
      ]) {
        lines.set(p.pairId, pairNames(p.players.player1, p.players.player2));
      }
    }
    return lines;
  }, [named]);
  return (id) => byPairId.get(id) ?? [`Pair ${id}`, ""];
}

/**
 * A short "First & First" label for a pair, from its name lines: first names
 * only, or "Pair <id>" when the pair has no resolved names.
 */
export function shortPairLabel(
  id: SwissPairId,
  [one, two]: [string, string],
): string {
  // Resolved names always fill both lines (a missing player is "—"), so an
  // empty second line means the pair has no names: the "Pair <id>" fallback.
  if (one === "—" || two === "") return `Pair ${id}`;
  const first = (name: string) => name.trim().split(" ")[0];
  return `${first(one)} & ${first(two)}`;
}
