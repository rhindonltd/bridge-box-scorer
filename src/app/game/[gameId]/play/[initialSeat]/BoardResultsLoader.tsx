"use client";

import { useState } from "react";
import {
  TravellerProvider,
  useTravellerContext,
} from "@/context/TravellerContext";
import { BoardResultsPage } from "@/app/game/[gameId]/play/[initialSeat]/BoardResultsPage";
import { PlayHeaderMenu } from "@/app/game/[gameId]/play/[initialSeat]/PlayHeaderMenu";
import type { HeaderMenuItem } from "@/components/layout/HeaderMenu";
import { FullScreenSpinner } from "@/components/common/Spinner";
import type { GameType, ScoringType } from "@/model/game-types";
import { teamBoardResult } from "@/modules/scoring";
import { teamBoardResultTable } from "@/modules/results-views";
import { useScoredBoard } from "./use-scored-board";

/**
 * The board-results screen after a board is confirmed: the board's live
 * traveller (and, for teams, this table's result against the other room), with
 * the deal once one has been entered.
 */
export function BoardResultsLoader({
  gameId,
  seat,
  gameType,
  scoringType,
  boardNumber,
  lastBoardOfRound,
  onNext,
}: {
  gameId: string;
  seat: string;
  gameType: GameType;
  scoringType: ScoringType;
  boardNumber: number;
  lastBoardOfRound: boolean;
  onNext: () => void;
}) {
  // The traveller for the board comes live from the traveller context. The
  // board-results screen builds its own play header menu (it contributes the
  // Results / Deal view options), so no headerRight is threaded in here.
  return (
    <TravellerProvider boardNumber={boardNumber}>
      <BoardResultsContent
        gameId={gameId}
        seat={seat}
        gameType={gameType}
        scoringType={scoringType}
        board={boardNumber}
        lastBoardOfRound={lastBoardOfRound}
        onNext={onNext}
      />
    </TravellerProvider>
  );
}

function BoardResultsContent({
  gameId,
  seat,
  gameType,
  scoringType,
  board,
  lastBoardOfRound,
  onNext,
}: {
  gameId: string;
  seat: string;
  gameType: GameType;
  scoringType: ScoringType;
  board: number;
  lastBoardOfRound: boolean;
  onNext: () => void;
}) {
  const isTeams = gameType === "TEAMS";

  // When a deal has been entered for the board, the player can switch the main
  // view between the results and the hand diagram. That choice lives in the
  // play header menu (below), so it sits with the other header actions rather
  // than adding a control to the board area. `false` = results (the default).
  const [showDeal, setShowDeal] = useState(false);

  // The board's pooled traveller: for a teams game the field-wide view is
  // cross-IMP (the "X-IMP" side of the toggle); for pairs it is the game's own
  // scoring type.
  const scoredBoard = useScoredBoard(
    gameId,
    board,
    isTeams ? "XIMP" : scoringType,
  );
  // The deal for the board being viewed rides the same traveller context, so
  // it appears (and updates live) once anyone has entered it. For a teams game
  // the pooled instances also drive the "Team Result" table (this table vs the
  // other room), built from the board rows every device already holds.
  const { deal, instances } = useTravellerContext();

  const teamResultTable = isTeams
    ? teamBoardResultTable(
        teamBoardResult(
          instances.map((i) => ({
            tableNumber: i.tableNumber,
            ns: i.participants.ns,
            ew: i.participants.ew,
            result: i.currentResult as never,
            status: i.status,
            seatsSwapped: i.seatsSwapped,
          })),
          board,
          seat,
        ),
      )
    : null;

  if (!scoredBoard) {
    return <FullScreenSpinner />;
  }

  // A deal (once entered) adds a "Results / Deal" choice to the play header
  // menu, with the current view ticked.
  const viewItems: HeaderMenuItem[] = deal
    ? [
        {
          label: "Results",
          active: !showDeal,
          onSelect: () => setShowDeal(false),
        },
        { label: "Deal", active: showDeal, onSelect: () => setShowDeal(true) },
      ]
    : [];

  return (
    <BoardResultsPage
      board={board}
      lastBoardOfRound={lastBoardOfRound}
      scoredBoard={scoredBoard}
      teamResultTable={teamResultTable}
      deal={deal}
      showDeal={showDeal}
      onNext={onNext}
      headerRight={
        <PlayHeaderMenu gameId={gameId} seat={seat} extraItems={viewItems} />
      }
    />
  );
}
