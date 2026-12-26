import type { Seat } from "@/model/participants";
import { apiRequest } from "@/lib/client/api-request";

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

/** One occupant's eligibility choice for {@link setSubstitutionOptions}. */
export interface OccupantEligibilityInput {
  /** The occupancy's surrogate id. */
  id: number;
  /** true ⇒ eligible (ranked); false ⇒ without standing (unranked). */
  eligible: boolean;
}

/**
 * Set a §2.4.7 handover seat's Substitutions options — the director's two
 * toggles: "Split by board?" (per seat) and "Eligible for local ranking?" (per
 * occupant). Director-only; writes `split` on both occupancies + each
 * occupant's standing, then re-broadcasts the standings. Throws with the
 * server's error message on failure.
 */
export async function setSubstitutionOptions(
  gameId: string,
  seat: string,
  options: {
    split: boolean;
    eligibility: OccupantEligibilityInput[];
    /** Main pair's occupancy id (merged-line identity; split=false only). */
    mainOccupancyId?: number;
  },
): Promise<void> {
  await apiRequest(`/api/games/${gameId}/substitutions`, {
    method: "PATCH",
    body: {
      seat,
      split: options.split,
      eligibility: options.eligibility,
      ...(options.mainOccupancyId != null
        ? { mainOccupancyId: options.mainOccupancyId }
        : {}),
    },
    asDirectorOf: gameId,
    errorMessage: "Failed to set substitution options",
  });
}

/**
 * Design §11 (director-only): how a late / withdrawn pair's missed boards
 * score — AVERAGE (AVE−/AVE+) or REMOVED. Throws the server's message.
 */
export async function setAbsenceTreatment(
  gameId: string,
  seat: string,
  treatment: "AVERAGE" | "REMOVED",
): Promise<void> {
  await apiRequest(`/api/games/${gameId}/absences`, {
    method: "PATCH",
    body: { seat, treatment },
    asDirectorOf: gameId,
    errorMessage: "Failed to save",
  });
}

/**
 * Design §11 (director-only): withdraw a pair from the round it is on. Throws
 * the server's message on failure. (Reinstating is not here — it goes through
 * a REINSTATE seat-transfer code the returning device claims.)
 */
export async function withdrawPairAsDirector(
  gameId: string,
  seat: string,
): Promise<void> {
  await apiRequest(`/api/games/${gameId}/pairs`, {
    method: "PATCH",
    body: { seat, action: "withdraw" },
    asDirectorOf: gameId,
    errorMessage: "Failed to withdraw the pair",
  });
}
