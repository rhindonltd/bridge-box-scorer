"use client";

import { ReactNode, useState } from "react";

const BUTTON_STYLE = {
  primary:
    "border-blue-600 bg-blue-600 text-white hover:bg-blue-700 focus-visible:ring-blue-500",
  secondary:
    "border-gray-300 bg-white text-gray-800 hover:bg-gray-100 focus-visible:ring-blue-500",
};

/**
 * A button that, once tapped, reveals a seat-transfer code panel with a line
 * of instructions above it. `renderPanel` is only called after the tap (the
 * panel mints its code when it mounts), so a director who never taps the
 * button never creates a code.
 *
 * Used for "Reinstate on a device" (a REINSTATE code the withdrawn pair's
 * device claims, which brings them back with a fresh token) and "Move to a new
 * device" (a code for a pair whose device has died; their standing and boards
 * are untouched).
 */
export function RevealCodePanel({
  buttonLabel,
  instructions,
  variant,
  renderPanel,
}: {
  buttonLabel: string;
  instructions: ReactNode;
  variant: keyof typeof BUTTON_STYLE;
  /** Builds the code panel. Called only once the button has been tapped. */
  renderPanel: () => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`w-full rounded-lg border py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${BUTTON_STYLE[variant]}`}
      >
        {buttonLabel}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-gray-700">{instructions}</p>
      {renderPanel()}
    </div>
  );
}
