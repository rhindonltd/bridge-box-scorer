"use client";

import { useState } from "react";
import type { ContractEntryInitial } from "@/hooks/use-contract-entry";
import { ContractWizard } from "@/app/game/[gameId]/play/[initialSeat]/ContractWizard";
import { WaitingForConfirmation } from "@/app/game/[gameId]/play/[initialSeat]/WaitingForConfirmation";
import { ResultMismatch } from "@/app/game/[gameId]/play/[initialSeat]/ResultMismatch";
import { RoundInfoPage } from "@/app/game/[gameId]/play/[initialSeat]/RoundInfoPage";
import { GameComplete } from "@/app/game/[gameId]/play/[initialSeat]/GameComplete";
import { EnterDealsPage } from "@/app/game/[gameId]/play/[initialSeat]/EnterDealsPage";
import { ScoringType, GameType } from "@/model/game-types";
import type { Player } from "@/db/game/tables/players";
import { SitOutPage } from "@/app/game/[gameId]/play/[initialSeat]/SitOutPage";
import { usePlayFlow } from "@/app/game/[gameId]/play/[initialSeat]/use-play-flow";
import {
  boardsSinceScoreBreak,
  type PlayState,
  type Schedule,
} from "@/modules/play-flow";
import { MoveInfoPage } from "@/app/game/[gameId]/play/[initialSeat]/MoveInfoPage";
import { AwaitingNextRoundPage } from "@/app/game/[gameId]/play/[initialSeat]/AwaitingNextRoundPage";
import { RoundResultsLoader } from "@/app/game/[gameId]/play/[initialSeat]/RoundResultsPage";
import { ScoreBreakPage } from "@/app/game/[gameId]/play/[initialSeat]/ScoreBreakPage";
import { parseSeat } from "@/model/participants";
import { PlayHeaderMenu } from "@/app/game/[gameId]/play/[initialSeat]/PlayHeaderMenu";
import { FullScreenSpinner } from "@/components/common/Spinner";
import { BoardResultsLoader } from "./BoardResultsLoader";
import { toSubmission } from "./contract-submission";

/** The handler callbacks the play screens fire, as returned by usePlayFlow. */
export type PlayHandlers = Pick<
  ReturnType<typeof usePlayFlow>,
  | "handleSitOutContinue"
  | "handleMoveInfoContinue"
  | "handleBoardResultsNext"
  | "handleScoreBreakContinue"
  | "handleRoundResultsContinue"
  | "handleDealsContinue"
  | "handleReenter"
  | "handleEnterRound"
  | "submitResult"
  | "withdrawSubmission"
  | "submitDeal"
>;

/**
 * Maps the current {@link PlayState} to its screen. Every live play screen
 * shares a header whose right-hand slot holds the play menu (Change device,
 * Pair details, …). A player can hand their seat to another device at any time
 * via that menu; leaving the table is setup-only, so it is NOT offered here.
 */
export function PlayStateRouter({
  schedule,
  playState,
  gameId,
  seat,
  gameType,
  scoringType,
  leadCardRequired,
  handlers,
}: {
  schedule: Schedule;
  playState: PlayState;
  gameId: string;
  seat: string;
  gameType: GameType;
  scoringType: ScoringType;
  leadCardRequired: boolean;
  handlers: PlayHandlers;
}) {
  const headerRight = <PlayHeaderMenu gameId={gameId} seat={seat} />;

  // The entry last submitted from the wizard. Kept here (this component stays
  // mounted while the wizard comes and goes) so that backing out of the waiting
  // screen returns to the result/lead step instead of restarting the flow. It
  // is dropped as soon as play moves on (mismatch, board results, ...).
  const [draft, setDraft] = useState<{
    board: number;
    entry: ContractEntryInitial;
  } | null>(null);
  if (
    draft &&
    playState.state !== "enterContract" &&
    playState.state !== "waiting"
  ) {
    setDraft(null);
  }

  switch (playState.state) {
    case "loading":
      return <FullScreenSpinner />;

    case "roundInfo": {
      const round = schedule.rounds[playState.roundIndex];

      // If this round is a sit-out, show the sit-out screen instead.
      if (round.sitOut) {
        return (
          <SitOutPage
            round={round.roundNumber}
            tableNumber={round.tableNumber}
            onHandleSitOutContinue={handlers.handleSitOutContinue}
            headerRight={headerRight}
          />
        );
      }

      return (
        <RoundInfoPage
          round={round.roundNumber}
          table={round.tableNumber!}
          boards={round.boards}
          players={
            round.players as { N: Player; S: Player; E: Player; W: Player }
          }
          halfMatch={round.halfMatch}
          opponentExpectedLate={round.opponentExpectedLate}
          opponentWithdrawn={round.opponentWithdrawn}
          sharesWithTable={round.sharesWithTable}
          onEnterRound={handlers.handleEnterRound}
          // Moving past an expected-late opponent reuses the sit-out advance
          // (next round, no server write) — both are "nothing to play here".
          onContinuePastLateOpponent={handlers.handleSitOutContinue}
          headerRight={headerRight}
        />
      );
    }

    case "enterContract": {
      const round = schedule.rounds[playState.roundIndex];
      // Skip boards already confirmed and boards missed because a pair is
      // absent (design §11) — neither is entered.
      const playedBoards = round.boardStatuses
        .filter((b) => b.status === "CONFIRMED" || b.status === "ABSENT")
        .map((b) => b.boardNumber);
      return (
        <ContractWizard
          round={round.roundNumber}
          table={round.tableNumber!}
          roundBoards={round.boards}
          playedBoards={playedBoards}
          leadCardRequired={leadCardRequired}
          draft={draft}
          headerRight={headerRight}
          onComplete={(data) => {
            const { result, lead, entry } = toSubmission(data);
            setDraft({ board: data.board, entry });
            handlers.submitResult(data.board, result, lead);
          }}
        />
      );
    }

    case "waiting": {
      const round = schedule.rounds[playState.roundIndex];
      const boardNumber = round.boards[playState.boardIndex];
      return (
        <WaitingForConfirmation
          boardNumber={boardNumber}
          result={playState.result}
          lead={playState.lead}
          onBack={handlers.withdrawSubmission}
          headerRight={headerRight}
        />
      );
    }

    case "mismatch":
      return (
        <ResultMismatch
          nsBoardNumber={playState.nsBoardNumber}
          nsResult={playState.nsResult}
          nsLead={playState.nsLead}
          ewBoardNumber={playState.ewBoardNumber}
          ewResult={playState.ewResult}
          ewLead={playState.ewLead}
          onReenter={handlers.handleReenter}
          headerRight={headerRight}
        />
      );

    case "boardResults": {
      const round = schedule.rounds[playState.roundIndex];
      const boardNumber = round.boards[playState.boardIndex];
      const lastBoardOfRound = playState.boardIndex === round.boards.length - 1;

      return (
        <BoardResultsLoader
          gameId={gameId}
          seat={seat}
          gameType={gameType}
          scoringType={scoringType}
          boardNumber={boardNumber}
          lastBoardOfRound={lastBoardOfRound}
          onNext={handlers.handleBoardResultsNext}
        />
      );
    }

    case "scoreBreak": {
      // A team's pairs keep their own seats' ids, so the pair's id names its
      // home table and whether it is the away (East/West) pair.
      const home = parseSeat(schedule.assignmentId);
      return (
        <ScoreBreakPage
          homeTable={home.tableNumber}
          away={home.direction === "EW"}
          onContinue={handlers.handleScoreBreakContinue}
          headerRight={headerRight}
        />
      );
    }

    case "roundResults":
      return (
        <RoundResultsLoader
          gameId={gameId}
          seat={seat}
          boards={boardsSinceScoreBreak(schedule.rounds, playState.roundIndex)}
          onContinue={handlers.handleRoundResultsContinue}
          headerRight={headerRight}
        />
      );

    case "enterDeals": {
      const round = schedule.rounds[playState.roundIndex];
      return (
        <EnterDealsPage
          boards={round.boards}
          onSubmitDeal={handlers.submitDeal}
          onDone={handlers.handleDealsContinue}
          headerRight={headerRight}
        />
      );
    }

    case "moveInfo": {
      const roundSchedule = schedule.rounds[playState.nextRoundIndex];

      return (
        <MoveInfoPage
          roundNumber={roundSchedule.roundNumber}
          tableNumber={roundSchedule.tableNumber}
          side={roundSchedule.side}
          sitOut={roundSchedule.sitOut ?? false}
          onMoveInfoContinue={handlers.handleMoveInfoContinue}
          headerRight={headerRight}
        />
      );
    }

    case "awaitingNextRound":
      // Between rounds, waiting for the director to draw the next round (Swiss).
      // No Continue — the player can't advance until the draw; the flow reads
      // the play state again when the draw is announced and moves on by itself.
      return (
        <AwaitingNextRoundPage
          completedRound={playState.completedRound}
          headerRight={headerRight}
        />
      );

    case "gameComplete":
      return <GameComplete headerRight={headerRight} />;
  }
}
