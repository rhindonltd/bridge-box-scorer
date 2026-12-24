"use client";

import { PageLayout } from "@/components/layout/PageLayout";
import Button from "@/components/common/Button";
import TextField from "@/components/common/TextField";

/**
 * Presentational BridgeWebs settings form. Owns no data fetching — the parent
 * ({@link BridgewebsSettingsPage}) loads the configured status over SWR and
 * performs the save. The header's back arrow returns to the previous screen.
 * Splitting it out keeps the form storyable and testable without request
 * mocking.
 *
 * The password field is always edit-only: the stored password is never sent to
 * the client, so a blank password on an already-configured account means "keep
 * the existing one".
 */
export interface BridgewebsSettingsFormProps {
  club: string;
  password: string;
  /** Whether BridgeWebs credentials are already stored (changes copy + rules). */
  configured: boolean;
  saving: boolean;
  /** Status/validation message. "✅"-prefixed renders as success, else error. */
  message: string | null;
  onClubChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSave: (e: React.FormEvent) => void;
  onBack: () => void;
}

export function BridgewebsSettingsForm({
  club,
  password,
  configured,
  saving,
  message,
  onClubChange,
  onPasswordChange,
  onSave,
  onBack,
}: BridgewebsSettingsFormProps) {
  return (
    <PageLayout
      headerTitle="BridgeWebs"
      backAction={onBack}
      // Centre the form in the space between the header and the Save bar.
      centerContent={true}
      actions={
        <Button type="submit" form="bridgewebs-settings-form" disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </Button>
      }
    >
      <form
        id="bridgewebs-settings-form"
        onSubmit={onSave}
        className="px-6 py-6 max-w-sm w-full mx-auto"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Connect your club&apos;s BridgeWebs account to list the day&apos;s
            events when creating a game and upload results.
          </p>

          <TextField
            label="BridgeWebs Club Code"
            value={club}
            onChange={onClubChange}
            placeholder="e.g. anytownbc"
          />

          <TextField
            label="BridgeWebs Password"
            value={password}
            onChange={onPasswordChange}
            type="password"
            placeholder={
              configured ? "•••••••• (leave blank to keep)" : "Enter password"
            }
            autoComplete="new-password"
            hint={
              configured
                ? "A password is saved. Leave blank to keep it."
                : undefined
            }
            hintTone="success"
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
