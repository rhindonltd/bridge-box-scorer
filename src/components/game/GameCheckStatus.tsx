"use client";
import { CaptionedSpinner } from "@/components/common/Spinner";

export type GameCheckStatusProps = {
  /** Still asking the Bridge Box, or the question could not be answered. */
  state: "checking" | "failed";
  /** What the check is for, as it reads after "can be": "started", "finalised". */
  action: string;
  /** Ask again (shown when the check failed). */
  onRetry: () => void;
};

/**
 * What the Start Game and Finalise Game screens show until their check has
 * answered: a spinner while it runs, or, when it failed (the device lost its
 * connection, say), a message and a "Try again" button. Without this the
 * screens showed an empty "Resolve the following" list, as if there were
 * problems but none were named.
 */
export function GameCheckStatus({
  state,
  action,
  onRetry,
}: GameCheckStatusProps) {
  if (state === "checking") {
    return <CaptionedSpinner caption="Checking the game…" />;
  }
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-4">
      <div
        role="alert"
        className="flex w-full max-w-md flex-col items-center gap-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-6 text-center text-amber-900"
      >
        <div className="text-lg font-semibold">
          Couldn&rsquo;t check the game
        </div>
        <p className="text-sm">
          The Bridge Box didn&rsquo;t say whether the game can be {action}.
          Check this device is connected to it, then try again.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 rounded-lg bg-amber-800 px-5 py-2.5 text-base font-semibold text-white hover:bg-amber-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
