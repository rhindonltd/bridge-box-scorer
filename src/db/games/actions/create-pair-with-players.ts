import "server-only";
import { eq } from "drizzle-orm";
import { requireGameDb } from "@/db/games";
import { NewPlayer, players } from "@/db/games/tables/players";
import { seatOccupancy } from "@/db/games/tables/seat-occupancy";
import { teams } from "@/db/games/tables/teams";
import { deriveTeamId, parseSeat, PairSeat } from "@/model/participants";

/**
 * Create a seated pair and its two player rows in a single transaction, so a
 * failure to insert the occupancy row can never leave the two player rows
 * orphaned. The caller already holds the seat's secret key.
 *
 * Only an empty seat can be taken: when the seat already has an occupant
 * (another device seated a pair there first), nothing is written and the
 * result says so. The check runs inside the transaction, and better-sqlite3
 * runs a transaction start to finish without interleaving, so two devices
 * picking the same seat at once cannot both get it.
 *
 * This writes one whole-seat `seat_occupancy` row (`boards = null` — covers
 * every board the seat plays, the ordinary single-occupancy case). A later
 * mid-session handover adds a second occupancy for the same seat over a
 * disjoint board set.
 *
 * `teamName` is only meaningful for a Teams event and only for the home (NS)
 * pair, since a team is identified by its home table (see `deriveTeamId`). When
 * an NS pair is seated with a non-blank name, a `teams` row is upserted for the
 * team id. A blank/omitted name writes no team row, leaving the read-time
 * default (the North player's surname) in effect. Any name passed for a
 * non-NS seat is ignored defensively.
 */
export async function createPairWithPlayers(
  gameId: string,
  data: {
    initialSeat: PairSeat;
    player1: NewPlayer;
    player2: NewPlayer;
    secretKey: string;
    teamName?: string | null;
  },
): Promise<{ ok: true } | { ok: false; error: "SEAT_TAKEN" }> {
  const db = await requireGameDb(gameId);

  // A team name only applies to the home (NS) pair; trim and drop when blank so
  // the read-time surname fallback stays in effect.
  const trimmedTeamName = data.teamName?.trim() || null;
  const isNsSeat = parseSeat(data.initialSeat).direction === "NS";
  const teamName = isNsSeat ? trimmedTeamName : null;

  return db.transaction((tx) => {
    const occupied = tx
      .select({ id: seatOccupancy.id })
      .from(seatOccupancy)
      .where(eq(seatOccupancy.seat, data.initialSeat))
      .get();
    if (occupied) return { ok: false, error: "SEAT_TAKEN" } as const;
    const p1 = tx.insert(players).values(data.player1).returning().get();
    const p2 = tx.insert(players).values(data.player2).returning().get();

    tx.insert(seatOccupancy)
      .values({
        seat: data.initialSeat,
        // The ordinary case: one occupancy covering every board this seat
        // plays. A null board set means "all of this seat's boards".
        boards: null,
        player1: p1.id,
        player2: p2.id,
        secretKey: data.secretKey,
      })
      .run();

    if (teamName !== null) {
      const teamId = deriveTeamId(data.initialSeat);
      tx.insert(teams)
        .values({ teamId, teamName })
        .onConflictDoUpdate({ target: teams.teamId, set: { teamName } })
        .run();
    }
    return { ok: true } as const;
  });
}
