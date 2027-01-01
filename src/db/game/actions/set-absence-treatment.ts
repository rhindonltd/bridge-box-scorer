import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { requireGameDb } from "@/db/game";
import { expectedLateSeats } from "@/db/game/tables/expected-late-seats";
import { seatOccupancy } from "@/db/game/tables/seat-occupancy";
import type { AbsenceTreatment } from "@/model/absence";
import type { PairSeat } from "@/model/participants";

/**
 * Design §11 — the director's choice for a late / withdrawn pair's missed
 * boards: AVERAGE (AVE−/AVE+) or REMOVED. Written on the occupancy that carries
 * the LATE / WITHDRAWN standing, or on the expected-late mark for a seat nobody
 * has filled yet. Returns false when the seat has no absence to set.
 */
export async function setAbsenceTreatment(
  gameId: string,
  seat: string,
  treatment: AbsenceTreatment,
): Promise<boolean> {
  const db = requireGameDb(gameId);

  const updated = await db
    .update(seatOccupancy)
    .set({ withdrawalTreatment: treatment })
    .where(
      and(
        eq(seatOccupancy.seat, seat as PairSeat),
        inArray(seatOccupancy.standing, ["WITHDRAWN", "LATE"]),
      ),
    )
    .returning({ seat: seatOccupancy.seat });
  if (updated.length > 0) return true;

  const marked = await db
    .update(expectedLateSeats)
    .set({ treatment })
    .where(eq(expectedLateSeats.seat, seat as PairSeat))
    .returning({ seat: expectedLateSeats.seat });
  return marked.length > 0;
}
