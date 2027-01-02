"use client";

import { useState } from "react";
import { claimDirectorCode } from "@/lib/client/director-access";
import { ClaimDirectorCodeView } from "@/components/lobby/ClaimDirectorCodeView";

interface Props {
  gameId: string;
  gameName: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export function ClaimDirectorCode({
  gameId,
  gameName,
  onSuccess,
  onCancel,
}: Props) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function handleSubmit() {
    if (!code.trim()) return;

    setError(null);
    setLoading(true);

    // Sent as typed: share codes are matched case-insensitively by the server,
    // and the admin key is case-sensitive.
    claimDirectorCode(code.trim(), gameId)
      .then(() => onSuccess())
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to claim code"),
      )
      .finally(() => setLoading(false));
  }

  return (
    <ClaimDirectorCodeView
      gameName={gameName}
      code={code}
      error={error}
      loading={loading}
      onCodeChange={setCode}
      onSubmit={handleSubmit}
      onCancel={onCancel}
    />
  );
}
