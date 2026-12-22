"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest, userMessage } from "@/lib/client/api-request";
import { UpdateAdminKeyForm } from "@/app/settings/admin-key/UpdateAdminKeyForm";
import {
  ADMIN_KEY_LENGTH,
  ADMIN_KEY_WRONG_LENGTH,
} from "@/model/admin-key-policy";

/**
 * Container for the "update admin key" screen: owns the field state, the
 * length/match validation, and the save POST, delegating rendering to
 * {@link UpdateAdminKeyForm}.
 */
export function UpdateAdminKeyPage() {
  const router = useRouter();
  const [newKey, setNewKey] = useState("");
  const [confirmKey, setConfirmKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();

    const key = newKey.trim();

    if (key.length !== ADMIN_KEY_LENGTH) {
      setMessage(ADMIN_KEY_WRONG_LENGTH);
      return;
    }
    if (key !== confirmKey.trim()) {
      setMessage("Keys do not match");
      return;
    }

    setSaving(true);
    setMessage(null);

    try {
      await apiRequest("/api/system/admin-key", {
        method: "POST",
        asAdmin: true,
        body: { key },
        errorMessage: "Failed to update admin key",
      });
      setMessage("✅ Admin key updated");
      setNewKey("");
      setConfirmKey("");
    } catch (err) {
      // An ended admin session is cleared by apiRequest, which says so.
      setMessage(userMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <UpdateAdminKeyForm
      newKey={newKey}
      confirmKey={confirmKey}
      saving={saving}
      message={message}
      onNewKeyChange={setNewKey}
      onConfirmKeyChange={setConfirmKey}
      onSave={handleSave}
      onBack={() => router.back()}
    />
  );
}
