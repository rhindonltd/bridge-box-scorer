"use client";

import { useState } from "react";

import { ContractCode, buildContractCode } from "@/model/contract";
import { Card } from "@/model/common";
import { PlayedContractCode, SpecialBoardOutcome } from "@/model/result";
import {
  useContractEntry,
  type ContractStep,
} from "@/hooks/use-contract-entry";

import { StepLevel } from "@/components/contract-wizard/StepLevel";
import { StepSuit } from "@/components/contract-wizard/StepSuit";
import { StepDeclarer } from "@/components/contract-wizard/StepDeclarer";
import { StepOpeningLead } from "@/components/contract-wizard/StepOpeningLead";
import { StepResult } from "@/components/contract-wizard/StepResult";
import { StepConfirm } from "@/components/contract-wizard/StepConfirm";
import { StepAdjustedScore } from "@/components/contract-wizard/StepAdjustedScore";
import { StepWeightedScore } from "@/components/contract-wizard/StepWeightedScore";
import { StepAdjustmentType } from "@/components/contract-wizard/StepAdjustmentType";
import { StepTeamsRemoval } from "@/components/contract-wizard/StepTeamsRemoval";
import { StepVoidMatch } from "@/components/contract-wizard/StepVoidMatch";
import { StepPairsVoid } from "@/components/contract-wizard/StepPairsVoid";
import { StepMismatch } from "@/components/contract-wizard/StepMismatch";
import { WizardShell } from "@/components/contract-wizard/WizardShell";
import { TeamsRemovalFault } from "@/model/teams-removed-board";
import { VoidCause } from "@/model/teams-match-void";
import { PairsVoidCause } from "@/model/pairs-match-void";
import {
  MismatchSide,
  MismatchDirection,
  MismatchFault,
} from "@/model/swiss-mismatch";

export type DirectorWizardResult =
  | {
      type: "contract";
      contract: ContractCode | SpecialBoardOutcome;
      result: number;
      lead: Card | null;
    }
  | {
      type: "adjusted";
      nsPercent: number;
      ewPercent: number;
    }
  | {
      type: "weighted";
      components: { contract: PlayedContractCode; weight: number }[];
    }
  | {
      type: "cancel";
      nsPercent: number;
      ewPercent: number;
    }
  | {
      type: "removeTeams";
      fault: TeamsRemovalFault;
    }
  | {
      type: "voidMatch";
      cause: VoidCause;
    }
  | {
      type: "voidPairs";
      cause: PairsVoidCause;
    }
  | {
      type: "mismatch";
      side: MismatchSide;
      direction: MismatchDirection;
      fault: MismatchFault;
    }
  | {
      // Mark (swapped: true) or clear (false) the board as played the wrong way
      // round. The result itself is untouched.
      type: "seatsSwapped";
      swapped: boolean;
    };

interface DirectorContractWizardProps {
  boardNumber: number;
  round: number;
  table: number;
  leadCardRequired: boolean;
  /**
   * Whether to offer the §3.3.7 "Board Not Played (Teams)" and §3.3.6/§3.3.9
   * "Void Match (Teams)" branches on the hub. True for every teams game.
   */
  allowTeamsRulings?: boolean;
  /**
   * Whether this is a board-comparison teams game (BAM/PAB), so the teams
   * ruling steps phrase the indemnity in board-win terms rather than IMPs/VP.
   */
  boardComparison?: boolean;
  /**
   * Whether to offer the §3.3.8/§3.3.9 "Void Match (Pairs)" branch. True only
   * for Swiss Pairs games.
   */
  allowPairsVoid?: boolean;
  /**
   * Whether to offer the §3.5 "Mismatch (Swiss)" branch. True for any Swiss
   * game (pairs or teams), where a wrong draw can create a mismatch.
   */
  allowMismatch?: boolean;
  /**
   * Whether this is a teams game, so the mismatch step labels the sides as
   * teams rather than pairs.
   */
  teamsMismatch?: boolean;
  /**
   * Whether this board instance is currently marked "played the wrong way
   * round". Sets the hub button's label ("Mark Played Reversed" / "Clear
   * Reversed") and the value the toggle emits.
   */
  seatsSwapped?: boolean;
  onComplete: (data: DirectorWizardResult) => void;
  onBack: () => void;
}

/** The ruling branches the hub can open, besides entering a contract. */
type RulingStep =
  | "adjusted"
  | "weighted"
  | "cancel"
  | "teamsRemoval"
  | "voidTeams"
  | "voidPairs"
  | "mismatch";

/** The director wizard's steps: the hub, the contract entry, or a ruling. */
type DirectorStep = "hub" | ContractStep | RulingStep;

/**
 * The header title for each step. Level, suit and declarer all build the
 * contract, so they share one title.
 */
const STEP_TITLES: Record<DirectorStep, string> = {
  hub: "Adjust Result",
  level: "Enter Contract",
  suit: "Enter Contract",
  declarer: "Enter Contract",
  lead: "Opening Lead",
  result: "Enter Result",
  confirm: "Confirm",
  adjusted: "Adjusted Score",
  weighted: "Weighted Score",
  cancel: "Cancel / Foul Board",
  teamsRemoval: "Board Not Played (Teams)",
  voidTeams: "Void Match (Teams)",
  voidPairs: "Void Match (Pairs)",
  mismatch: "Mismatch (Swiss)",
};

/**
 * A variant of ContractWizard for director use.
 * Skips the board selection step (board is pre-selected from the traveller).
 * Does not require AssignmentContext. Shares the {@link WizardShell} chrome and
 * the {@link buildContractCode} assembly with the player wizard; the state
 * machine differs (starts at an adjustment-type hub, and has adjusted-score,
 * weighted-score and cancel/foul branches) so it is kept inline here rather
 * than forced onto the player's `useBoardFlow`.
 *
 * Flow: tapping a traveller row lands on the hub, which routes to one
 * of four sub-flows — Enter Contract (the Level→…→Confirm steps), Adjusted
 * Score, Weighted Score, or Cancel/Foul Board (the §3.3.2 reason picker). The
 * contract path keeps its Confirm review; the other three commit on their own
 * action. Back from any sub-flow returns to the hub; back from the hub calls
 * `onBack`.
 */
export function DirectorContractWizard({
  boardNumber,
  round,
  table,
  leadCardRequired,
  allowTeamsRulings = false,
  boardComparison = false,
  allowPairsVoid = false,
  allowMismatch = false,
  teamsMismatch = false,
  seatsSwapped = false,
  onComplete,
  onBack,
}: DirectorContractWizardProps) {
  const [step, setStep] = useState<DirectorStep>("hub");

  // The Level → … → Confirm contract-entry sub-flow, shared with the player
  // board wizard. Owns the contract / lead / result state, the forward
  // transitions, the reset, and back-navigation from Suit onwards.
  const contract = useContractEntry(leadCardRequired, setStep);
  const {
    level,
    suit,
    declarer,
    dbl,
    specialOutcome,
    leadSuit,
    leadRank,
    resultMode,
    resultValue,
    setLeadSuit,
    setLeadRank,
    onLevelSelected,
    onSpecialOutcome,
    onSuitSelected,
    onDeclarerSelected,
    onLeadComplete,
    onResultComplete,
  } = contract;

  const onSubmit = () => {
    if (specialOutcome) {
      onComplete({
        type: "contract",
        contract: specialOutcome,
        result: 0,
        lead: null,
      });
      return;
    }

    // The confirm step is only reachable after level, suit and declarer
    // have all been chosen (or via a special outcome, handled above), so the
    // "incomplete contract" else path here is defensive and unreachable.
    /* v8 ignore next -- unreachable: confirm requires a complete contract */
    if (level && suit && declarer !== null) {
      const contractCode = buildContractCode(level, suit, dbl, declarer);
      const lead: Card | null =
        leadSuit && leadRank ? (`${leadSuit}${leadRank}` as Card) : null;

      const numericResult = resultMode === "down" ? -resultValue : resultValue;
      onComplete({
        type: "contract",
        contract: contractCode,
        result: numericResult,
        lead,
      });
    }
  };

  const onAdjustedScoreSubmit = (nsPercent: number, ewPercent: number) => {
    onComplete({ type: "adjusted", nsPercent, ewPercent });
  };

  const onWeightedScoreSubmit = (
    components: { contract: PlayedContractCode; weight: number }[],
  ) => {
    onComplete({ type: "weighted", components });
  };

  const onCancelSubmit = (nsPercent: number, ewPercent: number) => {
    onComplete({ type: "cancel", nsPercent, ewPercent });
  };

  const onTeamsRemovalSubmit = (fault: TeamsRemovalFault) => {
    onComplete({ type: "removeTeams", fault });
  };

  const onVoidMatchSubmit = (cause: VoidCause) => {
    onComplete({ type: "voidMatch", cause });
  };

  const onVoidPairsSubmit = (cause: PairsVoidCause) => {
    onComplete({ type: "voidPairs", cause });
  };

  const onMismatchSubmit = (ruling: {
    side: MismatchSide;
    direction: MismatchDirection;
    fault: MismatchFault;
  }) => {
    onComplete({ type: "mismatch", ...ruling });
  };

  // --- Hub routing: entering the contract branch clears any stale state so a
  // re-entry (back to hub, pick a different branch) starts fresh. `reset` moves
  // to Level. ---

  const onEnterContract = () => contract.reset();

  // --- Back arrow logic ---

  // Suit → Confirm go back within the shared contract sub-flow. Level and every
  // ruling branch return to the hub; back from the hub leaves the wizard.
  const handleBack = () => {
    if (contract.contractBack(step) !== null) return;
    if (step === "hub") {
      onBack();
    } else {
      setStep("hub");
    }
  };

  // --- Step rendering ---

  const renderStep = () => {
    switch (step) {
      case "hub":
        return (
          <StepAdjustmentType
            onEnterContract={onEnterContract}
            onAdjustedScore={() => setStep("adjusted")}
            onWeightedScore={() => setStep("weighted")}
            onCancelBoard={() => setStep("cancel")}
            onRemoveTeamsBoard={
              allowTeamsRulings ? () => setStep("teamsRemoval") : undefined
            }
            onVoidTeamsMatch={
              allowTeamsRulings ? () => setStep("voidTeams") : undefined
            }
            onVoidPairsMatch={
              allowPairsVoid ? () => setStep("voidPairs") : undefined
            }
            onMismatch={allowMismatch ? () => setStep("mismatch") : undefined}
            seatsSwapped={seatsSwapped}
            onToggleSeatsSwapped={() =>
              onComplete({ type: "seatsSwapped", swapped: !seatsSwapped })
            }
          />
        );
      case "level":
        return (
          <StepLevel
            onLevelSelected={onLevelSelected}
            onSpecialOutcome={onSpecialOutcome}
          />
        );
      case "suit":
        return <StepSuit level={level!} onSuitSelected={onSuitSelected} />;
      case "declarer":
        return (
          <StepDeclarer
            level={level!}
            suit={suit!}
            onDeclarerSelected={onDeclarerSelected}
          />
        );
      case "lead":
        return (
          <StepOpeningLead
            onLeadComplete={onLeadComplete}
            initialSuit={leadSuit}
            initialRank={leadRank}
            onSuitChange={setLeadSuit}
            onRankChange={setLeadRank}
          />
        );
      case "result":
        return (
          <StepResult level={level!} onResultComplete={onResultComplete} />
        );
      case "confirm":
        return (
          <StepConfirm
            level={level}
            suit={suit}
            declarer={declarer}
            dbl={dbl}
            specialOutcome={specialOutcome}
            leadSuit={leadSuit}
            leadRank={leadRank}
            resultMode={resultMode}
            resultValue={resultValue}
            onSubmit={onSubmit}
          />
        );
      case "adjusted":
        return <StepAdjustedScore onSubmit={onAdjustedScoreSubmit} />;
      case "weighted":
        return <StepWeightedScore onSubmit={onWeightedScoreSubmit} />;
      case "cancel":
        return <StepAdjustedScore onSubmit={onCancelSubmit} />;
      case "teamsRemoval":
        return (
          <StepTeamsRemoval
            onSubmit={onTeamsRemovalSubmit}
            boardComparison={boardComparison}
          />
        );
      case "voidTeams":
        return (
          <StepVoidMatch
            onSubmit={onVoidMatchSubmit}
            boardComparison={boardComparison}
          />
        );
      case "voidPairs":
        return <StepPairsVoid onSubmit={onVoidPairsSubmit} />;
      case "mismatch":
        return (
          <StepMismatch teams={teamsMismatch} onSubmit={onMismatchSubmit} />
        );
    }
  };

  return (
    <WizardShell
      title={STEP_TITLES[step]}
      round={round}
      table={table}
      headerRight={
        <span className="text-base font-semibold text-gray-600">Director</span>
      }
      showBack
      onBack={handleBack}
      subHeaderRight={
        <span className="px-4 py-2 text-lg font-bold bg-white text-blue-900 rounded-lg border-2 border-blue-300 shadow-sm">
          Board {boardNumber}
        </span>
      }
    >
      {renderStep()}
    </WizardShell>
  );
}
