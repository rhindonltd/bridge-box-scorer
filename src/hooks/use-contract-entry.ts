"use client";

import { useState } from "react";
import {
  buildContractCode,
  ContractCode,
  ContractSuit,
  Doubling,
  Level,
} from "@/model/contract";
import { SpecialBoardOutcome } from "@/model/result";
import { cardOf, Card, Direction, Rank, Suit } from "@/model/common";

/**
 * The steps of the contract-entry sub-flow, in order. "lead" is skipped when
 * the game does not record the opening lead.
 */
export type ContractStep =
  "level" | "suit" | "declarer" | "lead" | "result" | "confirm";

/** Pre-filled state for {@link useContractEntry} (e.g. returning from the waiting screen). */
export interface ContractEntryInitial {
  level?: Level | null;
  suit?: ContractSuit | null;
  declarer?: Direction | null;
  dbl?: Doubling;
  specialOutcome?: SpecialBoardOutcome | null;
  leadSuit?: Suit | null;
  leadRank?: Rank | null;
  resultMode?: "made" | "down";
  resultValue?: number;
}

/**
 * The contract-entry sub-flow shared by the player board wizard
 * ({@link import("./use-board-flow").useBoardFlow}) and the director correction
 * wizard (`DirectorContractWizard`): the Level → Suit → Declarer → (Opening
 * Lead) → Result → Confirm run that assembles a played contract.
 *
 * Both wizards drive this sub-flow with the same {@link ContractStep} names,
 * differing only in what comes before "level" (the player's board picker vs
 * the director's adjustment hub) and, for the director, the extra ruling
 * branches. So this hook owns the contract/lead/result state, the forward
 * transition handlers, the reset, and the back-navigation from "suit" onwards;
 * each wizard handles back from "level" and its own steps.
 *
 * `setStep` is the owning wizard's step setter, so the shared transitions move
 * the wizard through the common steps while the wizard still owns the state.
 */
export function useContractEntry(
  leadCardRequired: boolean,
  setStep: (step: ContractStep) => void,
  initial?: ContractEntryInitial,
) {
  // Contract state
  const [level, setLevel] = useState<Level | null>(initial?.level ?? null);
  const [suit, setSuit] = useState<ContractSuit | null>(initial?.suit ?? null);
  const [declarer, setDeclarer] = useState<Direction | null>(
    initial?.declarer ?? null,
  );
  const [dbl, setDbl] = useState<Doubling>(initial?.dbl ?? "");
  const [specialOutcome, setSpecialOutcome] =
    useState<SpecialBoardOutcome | null>(initial?.specialOutcome ?? null);

  // Lead state
  const [leadSuit, setLeadSuit] = useState<Suit | null>(
    initial?.leadSuit ?? null,
  );
  const [leadRank, setLeadRank] = useState<Rank | null>(
    initial?.leadRank ?? null,
  );

  // Result state
  const [resultMode, setResultMode] = useState<"made" | "down">(
    initial?.resultMode ?? "made",
  );
  const [resultValue, setResultValue] = useState(initial?.resultValue ?? 0);

  // --- Forward transition handlers (identical in both wizards) ---

  const onLevelSelected = (selectedLevel: Level) => {
    setLevel(selectedLevel);
    setSpecialOutcome(null);
    setStep("suit");
  };

  const onSpecialOutcome = (outcome: SpecialBoardOutcome) => {
    setSpecialOutcome(outcome);
    setLevel(null);
    setSuit(null);
    setDeclarer(null);
    setDbl("");
    setStep("confirm");
  };

  const onSuitSelected = (selectedSuit: ContractSuit) => {
    setSuit(selectedSuit);
    setStep("declarer");
  };

  const onDeclarerSelected = (
    selectedDeclarer: Direction,
    selectedDbl: Doubling,
  ) => {
    setDeclarer(selectedDeclarer);
    setDbl(selectedDbl);
    setStep(leadCardRequired ? "lead" : "result");
  };

  const onLeadComplete = (selectedSuit: Suit, selectedRank: Rank) => {
    setLeadSuit(selectedSuit);
    setLeadRank(selectedRank);
    setStep("result");
  };

  const onResultComplete = (mode: "made" | "down", value: number) => {
    setResultMode(mode);
    setResultValue(value);
    setStep("confirm");
  };

  /**
   * Reset the whole sub-flow to a clean contract entry at "level". Used when
   * (re-)entering the contract branch (the director hub's "Enter Contract").
   */
  const reset = () => {
    setLevel(null);
    setSuit(null);
    setDeclarer(null);
    setDbl("");
    setSpecialOutcome(null);
    setLeadSuit(null);
    setLeadRank(null);
    setResultMode("made");
    setResultValue(0);
    setStep("level");
  };

  /**
   * The played contract, its opening lead and the signed result (overtricks
   * positive, undertricks negative) for a result of `value` tricks `mode`.
   *
   * Only called from the result or confirm step, which come after level, suit
   * and declarer are all chosen; an incomplete contract here is a bug in the
   * wizard, so it throws rather than submitting nothing.
   */
  const playedResult = (
    mode: "made" | "down",
    value: number,
  ): { contract: ContractCode; result: number; lead: Card | null } => {
    if (!level || !suit || declarer === null) {
      throw new Error("The contract is not complete yet");
    }
    return {
      contract: buildContractCode(level, suit, dbl, declarer),
      result: mode === "down" ? -value : value,
      lead: cardOf(leadSuit, leadRank),
    };
  };

  /** The step before each contract step; "level" is each wizard's own. */
  const previousStep: Partial<Record<ContractStep, () => ContractStep>> = {
    suit: () => "level",
    declarer: () => "suit",
    lead: () => "declarer",
    result: () => (leadCardRequired ? "lead" : "declarer"),
    // A special outcome (PO / NP) went straight from Level to Confirm.
    confirm: () => (specialOutcome ? "level" : "result"),
  };

  /**
   * Back-navigation within the contract steps after "level". Returns the step
   * moved to, or `null` when `step` is not one of them, so the owning wizard
   * handles back from "level" (board picker vs hub) and from its own steps.
   */
  const contractBack = (step: string): ContractStep | null => {
    const previous = previousStep[step as ContractStep]?.();
    if (!previous) return null;
    setStep(previous);
    return previous;
  };

  return {
    // state
    level,
    suit,
    declarer,
    dbl,
    specialOutcome,
    leadSuit,
    leadRank,
    resultMode,
    resultValue,
    // lead setters (the opening-lead step edits these directly)
    setLeadSuit,
    setLeadRank,
    // transitions
    onLevelSelected,
    onSpecialOutcome,
    onSuitSelected,
    onDeclarerSelected,
    onLeadComplete,
    onResultComplete,
    reset,
    contractBack,
    playedResult,
  };
}
