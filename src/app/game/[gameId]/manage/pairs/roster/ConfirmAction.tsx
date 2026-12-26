"use client";

import { useState } from "react";
import { errorMessage } from "@/lib/client/error-message";

/**
 * A button that asks for confirmation, runs an async action, and shows its
 * error if it fails. `danger` styles it red for destructive actions.
 */
export function ConfirmAction({
  label,
  confirm,
  danger = false,
  run,
}: {
  label: string;
  /** The question shown before the action runs. */
  confirm: string;
  danger?: boolean;
  /** Rejects with a message on failure, which is shown. */
  run: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      await run();
      setConfirming(false);
    } catch (err) {
      setError(errorMessage(err, "Could not do that. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const primary = danger
    ? "border-red-600 bg-red-600 hover:bg-red-700 focus-visible:ring-red-500"
    : "border-blue-600 bg-blue-600 hover:bg-blue-700 focus-visible:ring-blue-500";

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className={`w-full rounded-lg border py-2 text-sm font-semibold text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${primary}`}
      >
        {label}
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-gray-700">{confirm}</p>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={busy}
          className="flex-1 rounded-lg border border-gray-200 bg-white py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void go()}
          disabled={busy}
          className={`flex-1 rounded-lg border py-2 text-sm font-semibold text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-gray-300 ${primary}`}
        >
          {busy ? "Working..." : "Confirm"}
        </button>
      </div>
    </div>
  );
}
