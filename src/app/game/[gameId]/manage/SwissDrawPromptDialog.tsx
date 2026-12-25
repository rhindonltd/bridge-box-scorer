"use client";
import Button from "@/components/common/Button";
import { Modal, ModalDescription, ModalTitle } from "@/components/common/Modal";

/**
 * Asks a director whether to draw the next Swiss round, once every result for
 * the current round is in. Draw takes them to the draw screen; Cancel (or
 * Escape, or a tap outside) leaves them where they are.
 */
export function SwissDrawPromptDialog({
  open,
  round,
  nextRound,
  onDraw,
  onCancel,
}: {
  open: boolean;
  /** The round whose results are all in. */
  round: number;
  /** The round a draw would make. */
  nextRound: number;
  onDraw: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel}>
      <ModalTitle className="text-lg font-semibold text-gray-900">
        Round {round} is complete
      </ModalTitle>
      <ModalDescription className="mt-2 text-sm text-gray-600">
        All results for round {round} are in. Draw round {nextRound} now?
      </ModalDescription>
      <div className="mt-6 flex gap-3">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={onDraw}>Draw round {nextRound}</Button>
      </div>
    </Modal>
  );
}
