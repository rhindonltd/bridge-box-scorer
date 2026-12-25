"use client";

import { useState } from "react";
import { heldSeats } from "@/lib/client/player-token";
import { newOwnSignInId } from "@/lib/client/director-alerts-seen";
import { setAdminToken } from "@/lib/client/admin-token";
import { AdminKeyEntryView } from "@/app/settings/AdminKeyEntryView";
import { apiRequest, userMessage } from "@/lib/client/api-request";

interface Props {
  onSuccess: () => void;
}

export function AdminKeyEntry({ onSuccess }: Props) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    const key = code.trim();
    if (!key) return;

    setError(null);
    setLoading(true);

    try {
      const { adminToken } = await apiRequest<{ adminToken: string }>(
        "/api/system/admin-key/verify",
        {
          method: "POST",
          // Held seats let the directors' alert say who this device is; the
          // origin id lets this device skip that alert itself.
          body: { key, seats: heldSeats(), originId: newOwnSignInId() },
          errorMessage: "Incorrect admin key",
        },
      );
      setAdminToken(adminToken);
      onSuccess();
    } catch (err) {
      setError(userMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AdminKeyEntryView
      code={code}
      error={error}
      loading={loading}
      onCodeChange={setCode}
      onSubmit={handleSubmit}
    />
  );
}
