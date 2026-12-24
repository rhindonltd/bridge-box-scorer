"use client";

import { PageLayout } from "@/components/layout/PageLayout";
import Button from "@/components/common/Button";
import TextField from "@/components/common/TextField";

/**
 * Presentational EBU settings form: the club's identity (name + EBU club
 * number, used on every results file) and the optional EBU login password
 * (only needed to submit results to the EBU). Owns no data fetching — the
 * parent ({@link import("./EbuSettingsPage").EbuSettingsPage}) loads the
 * current values over SWR and performs the save. The header's back arrow
 * returns to the previous screen. Splitting it out keeps the form storyable and
 * testable without request mocking.
 *
 * The password field is always edit-only: the stored password is never sent to
 * the client, so a blank password on an already-configured account means "keep
 * the existing one".
 */
export interface EbuSettingsFormProps {
  clubName: string;
  ebuNumber: string;
  password: string;
  /** Whether an EBU password is already stored (changes copy). */
  configured: boolean;
  saving: boolean;
  /** Status/validation message. "✅"-prefixed renders as success, else error. */
  message: string | null;
  onClubNameChange: (value: string) => void;
  onEbuNumberChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSave: (e: React.FormEvent) => void;
  onBack: () => void;
}

export function EbuSettingsForm({
  clubName,
  ebuNumber,
  password,
  configured,
  saving,
  message,
  onClubNameChange,
  onEbuNumberChange,
  onPasswordChange,
  onSave,
  onBack,
}: EbuSettingsFormProps) {
  return (
    <PageLayout
      headerTitle="EBU"
      backAction={onBack}
      // Centre the form in the space between the header and the Save bar.
      centerContent={true}
      actions={
        <Button type="submit" form="ebu-settings-form" disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </Button>
      }
    >
      <form
        id="ebu-settings-form"
        onSubmit={onSave}
        className="px-6 py-6 max-w-sm w-full mx-auto"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Your club&apos;s name and EBU number identify the club on published
            results and exported files.
          </p>

          <TextField
            label="Club Name"
            value={clubName}
            onChange={onClubNameChange}
            placeholder="e.g. Anytown Bridge Club"
          />

          <TextField
            label="EBU Club Number"
            value={ebuNumber}
            onChange={onEbuNumberChange}
            placeholder="e.g. 1234567"
          />

          <TextField
            label="EBU Password"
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
                : "Only needed to submit results to the EBU for masterpoints and NGS grading."
            }
            hintTone={configured ? "success" : "muted"}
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
