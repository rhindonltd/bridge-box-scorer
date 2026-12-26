"use client";

import { useRequiredGame } from "@/context/GameContext";
import { useTravellerContext } from "@/context/TravellerContext";
import { useSections } from "@/hooks/use-sections";
import type { BoardInstance } from "@/model/participants";
import { Traveller } from "./Traveller";

/**
 * The traveller view for the correction wizard. Reads the board's instances
 * live from the shared traveller context (same data path as the display /
 * play-page traveller), so a director's own override — or a concurrent result —
 * updates the list without a refetch. Must render inside a
 * `TravellerProvider` for the board.
 */
export function CorrectResultTraveller({
  boardNumber,
  onLineSelected,
  onBack,
}: {
  boardNumber: number;
  onLineSelected: (instance: BoardInstance) => void;
  onBack: () => void;
}) {
  const { instances, deal, teamMatches, isLoading } = useTravellerContext();
  const { game } = useRequiredGame();
  const { sections } = useSections(game.gameId);
  // Same rule as the player Board Results screen: the section only means
  // something when results are combined across more than one section.
  const hideSection = !(sections.length > 1 && game.combinedRanking);

  return (
    <Traveller
      hideSection={hideSection}
      boardNumber={boardNumber}
      instances={instances}
      deal={deal}
      teamMatches={teamMatches}
      isLoading={isLoading}
      onLineSelected={onLineSelected}
      onBack={onBack}
    />
  );
}
