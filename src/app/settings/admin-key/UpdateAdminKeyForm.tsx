"use client";

import { PageLayout } from "@/components/layout/PageLayout";
import Button from "@/components/common/Button";
import TextField from "@/components/common/TextField";

/**
 * Presentational "update admin key" form. Owns no logic — the parent
 * ({@link UpdateAdminKeyPage}) holds the field state, validation, and save.
 * The header's back arrow returns to the previous screen.
 */
export interface UpdateAdminKeyFormProps {
  newKey: string;
  confirmKey: string;
  saving: boolean;
  /** Status/validation message. "✅"-prefixed renders as success, else error. */
  message: string | null;
  onNewKeyChange: (value: string) => void;
  onConfirmKeyChange: (value: string) => void;
  onSave: (e: React.FormEvent) => void;
  onBack: () => void;
}

export function UpdateAdminKeyForm({
  newKey,
  confirmKey,
  saving,
  message,
  onNewKeyChange,
  onConfirmKeyChange,
  onSave,
  onBack,
}: UpdateAdminKeyFormProps) {
  return (
    <PageLayout
      headerTitle="Update Admin Key"
      backAction={onBack}
      // Centre the form in the space between the header and the action bar.
      centerContent={true}
      actions={
        <Button type="submit" form="admin-key-form" disabled={saving}>
          {saving ? "Saving..." : "Update Key"}
        </Button>
      }
    >
      <form
        id="admin-key-form"
        onSubmit={onSave}
        className="px-6 py-6 max-w-sm w-full mx-auto"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            The admin key controls access to this Settings section and device
            configuration. Keep it somewhere safe.
          </p>

          <TextField
            label="New Admin Key"
            value={newKey}
            onChange={onNewKeyChange}
            type="password"
            placeholder=""
            autoComplete="new-password"
          />

          <TextField
            label="Confirm Admin Key"
            value={confirmKey}
            onChange={onConfirmKeyChange}
            type="password"
            placeholder=""
            autoComplete="new-password"
          />

          {message && (
            <p
              className={`text-base text-center ${message.startsWith("✅") ? "text-green-700" : "text-red-600"}`}
            >
              {message}
            </p>
          )}
        </div>
      </form>
    </PageLayout>
  );
}
