import "server-only";
import { requireGameDb } from "@/db/games";
import { seatOccupancy } from "@/db/games/tables/seat-occupancy";
import { players } from "@/db/games/tables/players";
import { eq } from "drizzle-orm";
import { PairSeat } from "@/model/participants";
/**
 * Deletes a seated pair (its `seat_occupancy` row) and its two player records.
 *
 * Used pre-start to vacate a seat. In the single-occupancy setup phase a seat
 * has exactly one occupancy, so this removes it and the two players it named.
 * The three deletes are one transaction, so a power cut cannot leave a pair's
 * players behind without their seat.
 */
export async function deleteParticipant(gameId: string, seat: PairSeat) {
  const db = await requireGameDb(gameId);
  db.transaction((tx) => {
    const occupancy = tx
      .select()
      .from(seatOccupancy)
      .where(eq(seatOccupancy.seat, seat))
      .get();
    if (!occupancy) return;
    tx.delete(seatOccupancy).where(eq(seatOccupancy.seat, seat)).run();
    tx.delete(players).where(eq(players.id, occupancy.player1)).run();
    tx.delete(players).where(eq(players.id, occupancy.player2)).run();
  });
}
