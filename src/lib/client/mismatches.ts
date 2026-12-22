import { apiRequest } from "@/lib/client/api-request";
import type { SectionMismatchCandidate } from "@/modules/swiss";

/**
 * Director-only §3.5 mismatch candidate fetch. Like the section-management
 * calls this goes over HTTP with the director token in the `x-director-token`
 * header (not the socket): it is a one-shot read with no live push. The caller
 * reviews each candidate and, on confirm, emits `traveller:markMismatch` to
 * apply the §3.5.2 adjustment.
 */
export async function fetchMismatchCandidates(
  gameId: string,
  section: string,
): Promise<SectionMismatchCandidate[]> {
  const { candidates } = await apiRequest<{
    candidates: SectionMismatchCandidate[];
  }>(
    `/api/games/${gameId}/mismatch-candidates?section=${encodeURIComponent(section)}`,
    {
      asDirectorOf: gameId,
      errorMessage: "Failed to load mismatch candidates",
    },
  );
  return candidates;
}
