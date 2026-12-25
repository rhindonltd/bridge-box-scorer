import { DirectorGuard } from "@/app/game/[gameId]/manage/DirectorGuard";
import { NotFinalisedGuard } from "@/app/game/[gameId]/manage/StateGuards";
import { SwissDrawPrompt } from "@/app/game/[gameId]/manage/SwissDrawPrompt";

export default async function GameLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ gameId: string }>;
}) {
  const { gameId } = await params;

  return (
    <DirectorGuard gameId={gameId}>
      <NotFinalisedGuard gameId={gameId}>
        {children}
        {/* Swiss events: offer to draw the next round once results are in. */}
        <SwissDrawPrompt gameId={gameId} />
      </NotFinalisedGuard>
    </DirectorGuard>
  );
}
