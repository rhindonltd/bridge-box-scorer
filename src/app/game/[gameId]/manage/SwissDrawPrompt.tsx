"use client";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSwissDrawPrompt } from "@/app/game/[gameId]/manage/use-swiss-draw-prompt";
import type { SwissDrawStatus } from "@/model/swiss-draw-status";
import { SwissDrawPromptDialog } from "./SwissDrawPromptDialog";

/**
 * On the director's screens of a Swiss event, prompts to draw the next round
 * once the current round's results are all in (see {@link useSwissDrawPrompt}).
 * Draw goes to the draw screen (Manage → Movement); Cancel stays put. Either
 * way this device is not asked again until the next round. Not shown on the
 * draw screen itself, which has its own Draw button.
 *
 * Mounted by the manage layout, so it appears only behind the director check:
 * never on player screens or the public room display.
 */
export function SwissDrawPrompt({ gameId }: { gameId: string }) {
  const { prompt, markHandled } = useSwissDrawPrompt(gameId);
  const pathname = usePathname();
  const router = useRouter();
  const drawPath = `/game/${gameId}/manage/movement`;

  // Keep the last prompt's round numbers while the dialog fades out, so its
  // text does not change as it closes (updating state during render when the
  // prompt changes round, as React recommends for derived state).
  const [shown, setShown] = useState<SwissDrawStatus | null>(prompt);
  if (
    prompt &&
    (prompt.round !== shown?.round || prompt.section !== shown?.section)
  ) {
    setShown(prompt);
  }
  const { round = 0, nextRound = 0 } = prompt ?? shown ?? {};

  return (
    <SwissDrawPromptDialog
      open={prompt !== null && pathname !== drawPath}
      round={round}
      nextRound={nextRound}
      onDraw={() => {
        markHandled(round);
        router.push(drawPath);
      }}
      onCancel={() => markHandled(round)}
    />
  );
}
