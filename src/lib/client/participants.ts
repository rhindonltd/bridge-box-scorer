import { apiRequest } from "@/lib/client/api-request";
import type { Seat } from "@/model/participants";

/**
 * Director-only participant management over HTTP. The director token travels in
 * the `x-director-token` header; the server broadcasts the resulting participant
 * list. Throws with the server's error message on failure so callers can
 * surface it.
 */
export async function evictParticipant(
  gameId: string,
  seat: Seat,
): Promise<void> {
  await apiRequest(
    `/api/games/${gameId}/participants/${encodeURIComponent(seat)}`,
    {
      method: "DELETE",
      asDirectorOf: gameId,
      errorMessage: "Failed to evict participant",
    },
  );
}
