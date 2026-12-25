"use client";

import { useSWRConfig } from "swr";
import type { ClientSection } from "@/hooks/use-sections";
import { errorMessage } from "@/lib/client/error-message";
import { reportError } from "@/lib/client/report-error";
import {
  deleteSection,
  renameSection,
  updateSectionTables,
} from "@/lib/client/sections";
import { swrKeys } from "@/swr/swr-keys";

/**
 * The director's section edits on the Tables screen: change a section's table
 * count, rename it, or delete it. The server broadcasts the new section list
 * after each, which refreshes every screen showing it.
 */
export function useSectionTableActions(
  gameId: string,
  sections: ClientSection[],
  /** Selects a section; used to move off a section once it is deleted. */
  setSelected: (section: string) => void,
) {
  const { mutate } = useSWRConfig();

  async function resizeSection(section: string, tables: number) {
    const sectionsKey = swrKeys.sections(gameId);

    // Optimistically reflect the new table count in the sections cache so the
    // grid updates instantly instead of flickering at the old size until the
    // server round-trip + broadcast lands. `revalidate: false` keeps our
    // optimistic value until we choose to reconcile.
    void mutate(
      sectionsKey,
      (current?: { sections: ClientSection[] }) =>
        current
          ? {
              sections: current.sections.map((s) =>
                s.section === section ? { ...s, tables } : s,
              ),
            }
          : current,
      { revalidate: false },
    );

    try {
      await updateSectionTables(gameId, section, tables);
      // Success: the server broadcasts the authoritative section list, which
      // revalidates this key and reconciles any difference.
    } catch (err) {
      // Roll back to the server's truth and surface the shrink-guard message.
      void mutate(sectionsKey);
      alert(errorMessage(err, "Failed to update tables"));
    }
  }

  // Rename a section (e.g. to fix a typo in the label set at add time). The
  // broadcast section list updates the sections SWR key, so no mutate here.
  async function renameSectionLabel(section: string, label: string) {
    try {
      await renameSection(gameId, section, label);
    } catch (err) {
      reportError(err);
    }
  }

  // Delete a section after confirmation. Guarded server-side (and in the UI)
  // so the last section can never be removed. On success, move the selection
  // to a surviving section so the view never points at one that is gone.
  async function removeSection(section: string) {
    if (!confirm(`Delete section ${section}?`)) return;
    try {
      await deleteSection(gameId, section);
      const survivor = sections.find((s) => s.section !== section);
      /* v8 ignore else -- unreachable: Delete is only offered when multiSection,
         so another section always survives. */
      if (survivor) setSelected(survivor.section);
    } catch (err) {
      reportError(err);
    }
  }

  return { resizeSection, renameSectionLabel, removeSection };
}
