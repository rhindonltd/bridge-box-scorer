"use client";

import { useState } from "react";
import useSWR from "swr";
import { Spinner } from "@/components/common/Spinner";
import { useRequiredGame } from "@/context/GameContext";
import { TravellerProvider } from "@/context/TravellerContext";
import { getDirectorToken } from "@/lib/client/director-token";
import { errorMessage } from "@/lib/client/error-message";
import { fetcher } from "@/lib/client/fetcher";
import { emitWithAck } from "@/lib/client/socket";
import type { BoardInstance } from "@/model/participants";
import { swrKeys } from "@/swr/swr-keys";
import { SelectBoardPage } from "@/app/game/[gameId]/manage/travellers/SelectBoardPage";
import { CorrectResultTraveller } from "./CorrectResultTraveller";
import {
  DirectorContractWizard,
  DirectorWizardResult,
} from "./DirectorContractWizard";
import { directorRulingRequest, rulingOptionsFor } from "./director-ruling";

interface CorrectResultPageProps {
  onResultCorrected: () => void;
}

/** Where the director is in correcting a result. */
type WizardStep =
  | { step: "selectBoard" }
  | { step: "viewTraveller"; boardNumber: number }
  | {
      step: "enterContract";
      /** Sections share table and board numbers, so the line names its section. */
      section: string;
      boardNumber: number;
      roundNumber: number;
      tableNumber: number;
      /** Whether the selected instance is currently marked played-reversed. */
      seatsSwapped: boolean;
    }
  | { step: "saving" };

/**
 * The director's result correction: pick a board, pick a line on its
 * traveller, then enter the corrected result or a ruling in the wizard. The
 * ruling is sent over the socket (see `director-ruling.ts` for which event each
 * one uses); a failure returns to the board picker with the reason shown.
 */
export function CorrectResultPage({
  onResultCorrected,
}: CorrectResultPageProps) {
  const { game } = useRequiredGame();
  const rulingOptions = rulingOptionsFor(game);

  const [wizardStep, setWizardStep] = useState<WizardStep>({
    step: "selectBoard",
  });
  const [error, setError] = useState<string | null>(null);

  // The board list is a property of the movement (1..highest board in play),
  // effectively static once the movement is set, so it stays on HTTP/SWR.
  const { data: boardsData, isLoading: boardsLoading } = useSWR<{
    boards: number[];
  }>(
    wizardStep.step === "selectBoard" ? swrKeys.boards(game.gameId) : null,
    fetcher,
  );
  const boards = boardsData?.boards ?? [];

  function handleLineSelected(instance: BoardInstance) {
    setWizardStep({
      step: "enterContract",
      section: instance.section,
      boardNumber: instance.boardNumber,
      roundNumber: instance.roundNumber,
      tableNumber: instance.tableNumber,
      seatsSwapped: instance.seatsSwapped ?? false,
    });
  }

  /**
   * Send the completed wizard's ruling for the line it was opened on, then
   * finish, or show the reason and go back to the board picker. The line is
   * read from the step the wizard was opened on, before the step changes to
   * "saving".
   */
  async function handleWizardComplete(data: DirectorWizardResult) {
    // The wizard only renders in the "enterContract" step; this narrows it.
    /* v8 ignore next */
    if (wizardStep.step !== "enterContract") return;
    const { section, boardNumber, roundNumber, tableNumber } = wizardStep;
    const ruling = directorRulingRequest(data);

    setWizardStep({ step: "saving" });
    setError(null);
    try {
      await emitWithAck(ruling.event, {
        gameId: game.gameId,
        directorToken: getDirectorToken(game.gameId),
        section,
        boardNumber,
        roundNumber,
        tableNumber,
        ...ruling.extra,
      });
      onResultCorrected();
    } catch (err) {
      setError(errorMessage(err, ruling.errorMessage));
      setWizardStep({ step: "selectBoard" });
    }
  }

  switch (wizardStep.step) {
    case "selectBoard":
      return (
        <>
          {error && (
            <div className="bg-red-100 text-red-700 px-4 py-2 text-center text-sm">
              {error}
            </div>
          )}
          <SelectBoardPage
            boards={boards}
            isLoading={boardsLoading}
            onBoardSelected={(boardNumber) =>
              setWizardStep({ step: "viewTraveller", boardNumber })
            }
          />
        </>
      );

    case "viewTraveller":
      return (
        <TravellerProvider boardNumber={wizardStep.boardNumber}>
          <CorrectResultTraveller
            boardNumber={wizardStep.boardNumber}
            onLineSelected={handleLineSelected}
            onBack={() => setWizardStep({ step: "selectBoard" })}
          />
        </TravellerProvider>
      );

    case "enterContract":
      return (
        <DirectorContractWizard
          boardNumber={wizardStep.boardNumber}
          round={wizardStep.roundNumber}
          table={wizardStep.tableNumber}
          leadCardRequired={game.leadCardRequired}
          {...rulingOptions}
          seatsSwapped={wizardStep.seatsSwapped}
          onComplete={(data) => void handleWizardComplete(data)}
          onBack={() =>
            setWizardStep({
              step: "viewTraveller",
              boardNumber: wizardStep.boardNumber,
            })
          }
        />
      );

    case "saving":
      return (
        <div className="min-h-dvh flex items-center justify-center bg-white">
          <div className="flex flex-col items-center gap-4">
            <Spinner />
            <span className="text-gray-600">Saving override...</span>
          </div>
        </div>
      );
  }
}
