import { apiRequest, type ApiRequestOptions } from "@/lib/client/api-request";
import type { SelectedMovement } from "@/model/selected-movement";
/**
 * Director-only section management calls. These go over HTTP (not the socket):
 * the director token travels in the `x-director-token` header, and the server
 * broadcasts the resulting live update. Each awaits the response and throws
 * with the server's error message on failure so callers can surface validation
 * errors (duplicate letters, shrink/delete guards).
 */

/** Perform a director-authed section request, throwing on a non-ok response. */
async function directorFetch(
  gameId: string,
  path: string,
  init: { method: string; body?: unknown },
): Promise<void> {
  await apiRequest(`/api/games/${gameId}/sections${path}`, {
    method: init.method as ApiRequestOptions["method"],
    body: init.body,
    asDirectorOf: gameId,
    errorMessage: "Request failed",
  });
}

const sectionPath = (section: string) => `/${encodeURIComponent(section)}`;

export async function createSection(
  gameId: string,
  section: string,
  tables: number,
  label?: string,
): Promise<void> {
  await directorFetch(gameId, "", {
    method: "POST",
    body: { section, label, tables },
  });
}

/**
 * Split an existing section into two, moving its highest-numbered tables (and
 * the pairs seated at them) into a new section. `tablesToNewSection` is how
 * many tables move; the source keeps the rest. Pre-start only (the server
 * rejects a started game). Both resulting sections' movements are cleared
 * server-side since their table counts change.
 */
export async function splitSection(
  gameId: string,
  input: {
    from: string;
    newSection: string;
    tablesToNewSection: number;
    newLabel?: string;
    fromLabel?: string;
  },
): Promise<void> {
  await directorFetch(gameId, "/split", {
    method: "POST",
    body: input,
  });
}

export async function renameSection(
  gameId: string,
  section: string,
  label: string,
): Promise<void> {
  await directorFetch(gameId, sectionPath(section), {
    method: "PATCH",
    body: { label },
  });
}

export async function deleteSection(
  gameId: string,
  section: string,
): Promise<void> {
  await directorFetch(gameId, sectionPath(section), { method: "DELETE" });
}

export async function updateSectionTables(
  gameId: string,
  section: string,
  tables: number,
): Promise<void> {
  await directorFetch(gameId, `${sectionPath(section)}/tables`, {
    method: "PUT",
    body: { tables },
  });
}

/**
 * Save the section's movement, replacing any earlier choice, or clear it with
 * `null`. A Swiss spec is saved whole (there is no partial update), so a caller
 * changing only the stationary pairs passes the full, updated spec.
 */
export async function saveSectionMovement(
  gameId: string,
  section: string,
  movement: SelectedMovement | null,
): Promise<void> {
  await directorFetch(gameId, `${sectionPath(section)}/movement`, {
    method: "PUT",
    body: { movement },
  });
}
