"use client";
import { SelectGame } from "@/components/lobby/SelectGame";
import { useLobbyGames } from "@/components/lobby/use-lobby-games";
import { swrKeys } from "@/swr/swr-keys";
interface Props {
  onGameSelected: (gameId: string) => void;
}
/**
 * The "Export Game" picker: finalised games only. Anyone can open it (players
 * included) to download results; director-only actions live on the game's
 * export page. Kept current by `useLobbyGames`, so a game finalised on another
 * device, or while this one was offline, still appears.
 */
export default function ExportSelectGamePage({ onGameSelected }: Props) {
  const { games, isLoading } = useLobbyGames(swrKeys.finalisedGames());
  return (
    <SelectGame
      headerTitle="Export Game"
      games={games}
      isLoading={isLoading}
      onGameSelected={onGameSelected}
      emptyMessage="No finalised games yet. A director finalises a game from Manage Game."
      backHref="/"
    />
  );
}
