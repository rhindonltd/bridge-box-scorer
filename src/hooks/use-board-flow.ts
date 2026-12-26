"use client";

import { useState } from "react";
import {
  useContractEntry,
  type ContractEntryInitial,
  type ContractStep,
} from "./use-contract-entry";

/** The player's result-entry steps: the board picker, then the contract. */
export type BoardStep = "board" | ContractStep;

type Props = {
  leadCardRequired: boolean;
  /** All boards for the round. */
  roundBoards: number[];
  /** Boards already confirmed (not selectable). */
  playedBoards: number[];
  /**
   * A previously submitted entry to resume (the player backed out of the
   * waiting screen). Opens on the result step (or Level for a special outcome)
   * with everything pre-filled. Ignored if its board has since been played.
   */
  draft?: { board: number; entry: ContractEntryInitial } | null;
};

export function useBoardFlow({
  leadCardRequired,
  roundBoards,
  playedBoards,
  draft,
}: Props) {
  // The boards still available for selection.
  const selectableBoards = roundBoards.filter((b) => !playedBoards.includes(b));

  // When only one board is selectable, skip the board-selection screen and
  // go straight to result entry with that board pre-selected.
  const autoSelectedBoard =
    selectableBoards.length === 1 ? selectableBoards[0] : null;

  // Only resume a draft whose board can still be entered.
  const usableDraft =
    draft && selectableBoards.includes(draft.board) ? draft : null;
  // Step state: resume at the result step (Level for a special outcome) when
  // there is a draft; else Level when a board is auto-selected; else the picker.
  const [step, setStep] = useState<BoardStep>(
    usableDraft
      ? usableDraft.entry.specialOutcome
        ? "level"
        : "result"
      : autoSelectedBoard !== null
        ? "level"
        : "board",
  );

  // Board state — the board the player has chosen on the picker.
  const [selectedBoard, setSelectedBoard] = useState<number | null>(
    usableDraft ? usableDraft.board : autoSelectedBoard,
  );

  // The shared Level → … → Confirm contract-entry sub-flow.
  const contract = useContractEntry(
    leadCardRequired,
    setStep,
    usableDraft?.entry,
  );

  // --- Board picker transition, player-only ---
  const onBoardSelected = (board: number) => {
    setSelectedBoard(board);
    setStep("level");
  };

  // --- Back arrow logic ---

  const handleBack = () => {
    // Suit → Confirm go back within the shared contract sub-flow.
    if (contract.contractBack(step) !== null) return;
    // Back from Level returns to the board picker (unless the board was
    // auto-selected, in which case there is no picker to return to).
    if (step === "level") {
      if (autoSelectedBoard !== null) return;
      setSelectedBoard(null);
      setStep("board");
    }
  };

  return {
    level: contract.level,
    suit: contract.suit,
    declarer: contract.declarer,
    dbl: contract.dbl,
    specialOutcome: contract.specialOutcome,
    leadSuit: contract.leadSuit,
    leadRank: contract.leadRank,
    resultMode: contract.resultMode,
    resultValue: contract.resultValue,
    step,
    selectedBoard,
    // True when there was only one selectable board and it was auto-selected,
    // so the board-selection screen is skipped.
    boardAutoSelected: autoSelectedBoard !== null,

    handleBack,
    onBoardSelected,
    onLeadComplete: contract.onLeadComplete,
    playedResult: contract.playedResult,
    setLeadSuit: contract.setLeadSuit,
    setLeadRank: contract.setLeadRank,
    onResultComplete: contract.onResultComplete,
    onLevelSelected: contract.onLevelSelected,
    onSpecialOutcome: contract.onSpecialOutcome,
    onSuitSelected: contract.onSuitSelected,
    onDeclarerSelected: contract.onDeclarerSelected,
  };
}
