"use client";
import { swrKeys } from "@/swr/swr-keys";
import { useLobbyGames } from "@/components/lobby/use-lobby-games";
import { SelectGame } from "@/components/lobby/SelectGame";
interface Props {
  headerTitle: string;
  onGameSelected: (gameId: string) => void;
}
/** The games a device can join today, kept current (see `useLobbyGames`). */
export default function SelectGamePage({ headerTitle, onGameSelected }: Props) {
  const { games, isLoading } = useLobbyGames(swrKeys.joinableGames());
  return (
    <SelectGame
      headerTitle={headerTitle}
      games={games}
      isLoading={isLoading}
      onGameSelected={onGameSelected}
    />
  );
}
