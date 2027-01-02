"use client";

import { useMemo, useState } from "react";
import { Modal, ModalTitle } from "@/components/common/Modal";
import useSWR from "swr";
import { fetcher } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";
import {
  americanWhistPreview,
  circulationPreview,
  thurnerPreview,
  staggerPreview,
  headToHeadPreview,
  MovementByTable,
  RecommendedMovementSpecRef,
  TeamsMovementRef,
  generatedToMovementByTable,
  generateMitchell,
} from "@/modules/movement-catalog";
import { MovementDetailView } from "@/components/movement/MovementDetailView";
import { Spinner } from "@/components/common/Spinner";

/**
 * A movement the dialog can preview: a pairs recommendation (a generated
 * Mitchell or a pairs library spec) or a teams option (an American Whist or a
 * teams library movement).
 */
export interface PreviewableMovement {
  name: string;
  specRef: RecommendedMovementSpecRef | TeamsMovementRef;
}

/** The detail endpoint for a stored movement, or null for a generated one. */
function detailKey(specRef: PreviewableMovement["specRef"]): string | null {
  if (specRef.source === "db") return swrKeys.movementDetail(specRef.id);
  if (specRef.source === "library") {
    return swrKeys.teamsMovementDetail(specRef.id);
  }
  return null;
}

/**
 * Popup showing the full table/round breakdown for the previewed movement, with
 * a Close action (dismiss) and a "Select" action (persist and close).
 * Open when `movement` is non-null. The details content — including its data
 * fetch — is mounted only while open, so no request runs for a closed dialog.
 */
export function MovementPreviewDialog<M extends PreviewableMovement>({
  movement,
  saving,
  onClose,
  onConfirm,
}: {
  movement: M | null;
  saving: boolean;
  onClose: () => void;
  onConfirm: (movement: M) => void;
}) {
  // Keep showing the last movement while the dialog closes. The caller clears
  // `movement` at once, but the panel takes a moment to fade out, and without
  // its content it would be blank and have no title (so no accessible name).
  // The dialog unmounts its content once closed, so nothing is fetched then.
  const [shown, setShown] = useState(movement);
  if (movement !== null && movement !== shown) setShown(movement);

  return (
    <Modal
      open={movement != null}
      onClose={onClose}
      panelClassName="flex h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
    >
      {shown && (
        <MovementPreviewContent
          movement={shown}
          saving={saving}
          onClose={onClose}
          onConfirm={() => onConfirm(shown)}
        />
      )}
    </Modal>
  );
}

/**
 * Contents of the movement-preview popup. Generated movements (Mitchell,
 * American Whist) are previewed client-side; stored (pairs or teams library)
 * movements are fetched from their detail API. Mounted only
 * while the dialog is open so its fetch is scoped to an open popup.
 */
function MovementPreviewContent({
  movement,
  saving,
  onClose,
  onConfirm,
}: {
  movement: PreviewableMovement;
  saving: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  // DB-based movements need their full layout fetched. Generated Mitchells are
  // computed locally from the spec, so no request is made for them. The shared
  // fetcher already unwraps the `{ result }` success envelope, so `detail` is
  // the inner `{ name, tables }` payload.
  const { data: detail } = useSWR<{ tables: MovementByTable[] }>(
    detailKey(movement.specRef),
    fetcher,
  );

  const previewTables = useMemo<MovementByTable[] | null>(() => {
    if (movement.specRef.source === "generated") {
      try {
        return generatedToMovementByTable(
          generateMitchell(movement.specRef.spec),
        );
      } catch {
        // A spec the generator rejects has no preview to show.
        return null;
      }
    }
    if (movement.specRef.source === "circulation") {
      return circulationPreview(movement.specRef.spec);
    }
    if (movement.specRef.source === "thurner") {
      return thurnerPreview(movement.specRef.spec);
    }
    if (movement.specRef.source === "stagger") {
      return staggerPreview(movement.specRef.spec);
    }
    if (movement.specRef.source === "headToHead") {
      return headToHeadPreview(movement.specRef.spec);
    }
    if (movement.specRef.source === "americanWhist") {
      return americanWhistPreview(movement.specRef.spec);
    }
    return detail?.tables ?? null;
  }, [movement, detail]);

  return (
    <>
      <div className="shrink-0 border-b border-gray-200">
        <ModalTitle className="text-md font-bold text-gray-800 bg-gray-300 p-4">
          {movement.name}
        </ModalTitle>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {previewTables ? (
          <MovementDetailView tables={previewTables} />
        ) : (
          <div className="flex h-full min-h-40 items-center justify-center">
            <Spinner />
          </div>
        )}
      </div>

      <div className="flex shrink-0 gap-3 border-t p-3">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="flex-1 rounded-xl bg-gray-100 py-3 text-md font-bold text-gray-900 transition hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Close
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={saving || !previewTables}
          className="flex-1 rounded-xl bg-green-700 py-3 text-md font-bold text-white transition hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? "Selecting…" : "Select"}
        </button>
      </div>
    </>
  );
}
