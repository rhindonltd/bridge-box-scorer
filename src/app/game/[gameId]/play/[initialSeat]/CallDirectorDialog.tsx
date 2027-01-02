"use client";

import { useState } from "react";
import { Modal, ModalTitle } from "@/components/common/Modal";

import type { CallDirectorState } from "@/app/game/[gameId]/play/[initialSeat]/use-call-director";
import { describeTable } from "@/model/director-alert";

interface Props {
  state: CallDirectorState;
  onConfirm: () => void;
  onClose: () => void;
}

const primaryButton =
  "mt-6 w-full rounded-xl bg-blue-600 py-3 text-base font-semibold text-white transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60";
const secondaryButton =
  "mt-3 w-full rounded-xl bg-gray-100 py-3 text-base font-semibold text-gray-900 transition hover:bg-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

/**
 * The player's "Call Director" dialog. Presentational: the steps live in
 * {@link useCallDirector}. Confirm → "Director called" (naming the table and
 * how many times the pair has called) → "The director is on the way" once a
 * director has dismissed the popup.
 */
type OpenState = Exclude<CallDirectorState, { step: "closed" }>;

export function CallDirectorDialog({ state, onConfirm, onClose }: Props) {
  const open = state.step !== "closed";
  // The last step shown, kept while the dialog fades out so it does not go
  // blank as it closes.
  const [shown, setShown] = useState<OpenState>(
    state.step === "closed" ? { step: "confirm" } : state,
  );
  if (state.step !== "closed" && state !== shown) setShown(state);
  return (
    <Modal open={open} onClose={onClose}>
      {(shown.step === "confirm" || shown.step === "sending") && (
        <>
          <ModalTitle className="mb-2 text-lg font-semibold text-gray-900">
            Call the director?
          </ModalTitle>
          <p className="text-sm text-gray-600">
            The director will be asked to come to your table.
          </p>
          <button
            type="button"
            onClick={onConfirm}
            disabled={shown.step === "sending"}
            className={primaryButton}
          >
            {shown.step === "sending" ? "Calling…" : "Call Director"}
          </button>
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
        </>
      )}

      {shown.step === "called" && (
        <>
          <ModalTitle className="mb-2 text-lg font-semibold text-gray-900">
            Director called
          </ModalTitle>
          <p className="text-sm text-gray-600">
            The director has been asked to come to {describeTable(shown.table)}.
            {shown.calls > 1 && ` You have called ${shown.calls} times.`}
          </p>
          <button type="button" onClick={onClose} className={primaryButton}>
            OK
          </button>
        </>
      )}

      {shown.step === "answered" && (
        <>
          <ModalTitle className="mb-2 text-lg font-semibold text-gray-900">
            The director is on the way
          </ModalTitle>
          <p className="text-sm text-gray-600">Please stay at your table.</p>
          <button type="button" onClick={onClose} className={primaryButton}>
            OK
          </button>
        </>
      )}

      {shown.step === "error" && (
        <>
          <ModalTitle className="mb-2 text-lg font-semibold text-gray-900">
            Could not call the director
          </ModalTitle>
          <p role="alert" className="text-sm text-red-700">
            {shown.message}
          </p>
          <button type="button" onClick={onClose} className={primaryButton}>
            OK
          </button>
        </>
      )}
    </Modal>
  );
}
