/**
 * The line under the Tables header about the section's movement. A yellow
 * warning when the chosen movement no longer fits the section's table count;
 * otherwise the movement's name once it is known; otherwise nothing.
 * Information only: the movement is changed from the setup menu's Movement
 * page.
 */
export function SectionMovementNotice({
  mismatch,
  movementName,
}: {
  /** A movement is chosen but no longer matches the section's table count. */
  mismatch: boolean;
  /** The chosen movement's name, or null when none is chosen or it is loading. */
  movementName: string | null;
}) {
  if (mismatch) {
    return (
      <p
        role="status"
        data-testid="movement-warning-banner"
        className="shrink-0 border-b border-yellow-300 bg-yellow-50 px-4 py-3 text-sm font-medium text-yellow-900"
      >
        This section’s movement no longer fits its table count. Update the
        movement.
      </p>
    );
  }
  if (!movementName) return null;
  return (
    <p
      data-testid="selected-movement-summary"
      className="shrink-0 border-b border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-700"
    >
      <span className="text-gray-500">Movement: </span>
      <span className="font-semibold text-gray-900">{movementName}</span>
    </p>
  );
}
