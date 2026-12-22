"use client";

import { useId } from "react";
import type { ReactNode } from "react";
import DateField from "@/components/common/DateField";
import SelectField from "@/components/common/SelectField";
import TextField from "@/components/common/TextField";
import { Toggle } from "@/components/common/Toggle";
import { useTranslations } from "@/i18n/use-translations";
import { EVENT_TYPE_OPTIONS, isPairsChoice } from "@/model/event-type-choice";
import type { GameDetailsFormState } from "./use-game-details-form";

interface Props {
  /** The form's state, from {@link useGameDetailsForm}. */
  form: GameDetailsFormState;
  /**
   * The form's id, so a submit button outside the form (in the page's action
   * bar) can submit it with `form={formId}`.
   */
  formId: string;
  /** Called on submit. The caller validates with `form.validate()`. */
  onSubmit: () => void;
  /** Extra content shown after the fields, before the error (e.g. a notice). */
  children?: ReactNode;
  /** A failure from saving, shown at the bottom of the form. */
  error?: string | null;
}

/**
 * The Game Details fields (date, event name, director, event type, scoring and
 * the two toggles), shared by creating a game and editing one. The caller owns
 * the state ({@link useGameDetailsForm}), the page around the form, the submit
 * button and what saving does.
 *
 * The form is at least the height of the page's scroll area, with the fields
 * centred in it, so a short form sits in the middle of the screen while a tall
 * one (a small phone) still scrolls from the top.
 */
export function GameDetailsForm({
  form,
  formId,
  onSubmit,
  children,
  error,
}: Props) {
  const t = useTranslations();
  const leadCardLabelId = useId();
  const handEntryLabelId = useId();
  const eventNameModeLabelId = useId();

  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      // The form checks every field itself and highlights problems in red;
      // without this the browser would block a too-early Event Date with its
      // own tooltip before onSubmit runs.
      noValidate
      className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center p-4"
    >
      <div className="flex flex-col gap-4">
        {/* First, because the BridgeWebs events offered below are that day's
            events. */}
        <DateField
          label="Event Date"
          value={form.eventDate}
          min={form.today}
          onChange={form.changeEventDate}
          invalid={form.showErrors && !form.eventDateValid}
        />

        <div className="flex flex-col gap-1">
          {form.eventPickerAvailable && (
            <div className="flex items-center justify-between">
              <span
                id={eventNameModeLabelId}
                className="text-sm font-semibold text-gray-700"
              >
                Use BridgeWebs Event
              </span>
              <Toggle
                value={form.useBridgewebsEvent}
                offLabel="No"
                onLabel="Yes"
                labelledBy={eventNameModeLabelId}
                onChange={form.changeUseBridgewebsEvent}
              />
            </div>
          )}

          {form.showEventPicker ? (
            <SelectField
              label="Event Name"
              value={form.selectedBridgewebsEventId}
              options={[
                { label: "— Select an event —", value: "" },
                ...form.bridgewebsEvents.map((e) => ({
                  label: e.title,
                  value: e.id,
                })),
              ]}
              onSelect={form.selectBridgewebsEvent}
            />
          ) : (
            <TextField
              label="Event Name"
              value={form.eventName}
              onChange={form.setEventName}
              invalid={form.showErrors && !form.eventNameValid}
            />
          )}
        </div>

        <TextField
          label="Director Name"
          value={form.director}
          onChange={form.setDirector}
          invalid={form.showErrors && !form.directorValid}
        />

        {/* Event Type and Scoring side by side, each with its label above, so
            the whole form fits a small phone without scrolling. Event Type is
            only as wide as its longest option ("Swiss Teams"); Scoring takes
            the rest, as its longest option, "IMP (Victory Points)", is much
            longer. */}
        <div className="grid grid-cols-[auto_1fr] gap-3">
          <div className="min-w-0">
            <SelectField
              label="Event Type"
              value={form.eventType}
              options={EVENT_TYPE_OPTIONS}
              onSelect={form.setEventType}
              compact
            />
          </div>

          <div className="min-w-0">
            {form.eventType === "SWISS_TEAMS" ? (
              // Swiss Teams is always scored by IMP (Victory Points): the
              // round-by-round draw depends on VP standings, so no other
              // scoring method applies. No dropdown needed, but the label and
              // value keep the dropdowns' layout and height so the row lines up
              // with Event Type.
              <div className="flex flex-col gap-1">
                <span className="text-sm font-semibold text-gray-700">
                  Scoring
                </span>
                <span className="flex items-center border border-transparent px-2 py-3 text-base text-gray-700">
                  IMP (Victory Points)
                </span>
              </div>
            ) : isPairsChoice(form.eventType) ? (
              <SelectField
                label="Scoring"
                value={form.pairsScoring}
                options={[
                  { label: "Matchpoints", value: "MP" as const },
                  { label: "Cross-IMPs", value: "XIMP" as const },
                ]}
                onSelect={form.setPairsScoring}
                compact
              />
            ) : (
              <SelectField
                label="Scoring"
                value={form.teamsScoring}
                options={t.teamsScoringOptions}
                onSelect={form.setTeamsScoring}
                compact
              />
            )}
          </div>
        </div>

        <div className="flex items-center justify-between">
          <label
            id={leadCardLabelId}
            className="text-sm font-semibold text-gray-700"
          >
            Record Opening Lead
          </label>
          <Toggle
            value={form.leadCardRequired}
            offLabel="No"
            onLabel="Yes"
            labelledBy={leadCardLabelId}
            onChange={form.setLeadCardRequired}
          />
        </div>

        <div className="flex items-center justify-between">
          <label
            id={handEntryLabelId}
            className="text-sm font-semibold text-gray-700"
          >
            Allow Hand Entry
          </label>
          <Toggle
            value={form.handEntryEnabled}
            offLabel="No"
            onLabel="Yes"
            labelledBy={handEntryLabelId}
            onChange={form.setHandEntryEnabled}
          />
        </div>

        {children}

        {error && (
          <p role="alert" className="text-sm font-medium text-red-600">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
