"use client";

import TextField from "@/components/common/TextField";
import SelectField from "@/components/common/SelectField";
import { StepperInput } from "@/components/common/StepperInput";
import { MIN_SECTION_TABLES } from "@/model/section";
import {
  splittableSections,
  type SectionForm,
  type SectionModalSection,
} from "./section-modal-form";

/* v8 ignore next -- unreachable singular: both sides of a split always keep MIN_SECTION_TABLES (2) or more tables, so the count is never 1 */
const tablesNoun = (n: number) => (n === 1 ? "table" : "tables");

/**
 * The Split mode of the section modal: which section to divide (a dropdown
 * only when more than one can be split), how many of its tables move to the
 * new section, and a name for each side. The pairs seated at the moved tables
 * go with them.
 */
export function SplitSectionFields({
  form,
  onChange,
  sections,
  newSectionLetter,
}: {
  form: SectionForm;
  onChange: (change: Partial<SectionForm>) => void;
  sections: SectionModalSection[];
  newSectionLetter: string;
}) {
  const splittable = splittableSections(sections);
  const source = splittable.find((s) => s.letter === form.splitFrom);

  // The fields own their spacing so they read the same in the section modal
  // and on their own (the stories).
  return (
    <div className="flex flex-col gap-4">
      {splittable.length > 1 ? (
        <SelectField
          label="Section to split"
          value={form.splitFrom}
          options={splittable.map((s) => ({
            label:
              s.letter === s.label
                ? `Section ${s.letter}`
                : `Section ${s.letter} — ${s.label}`,
            value: s.letter,
          }))}
          onSelect={(letter) => {
            const picked = splittable.find((s) => s.letter === letter);
            onChange({
              splitFrom: letter,
              /* v8 ignore next -- unreachable: the picker only offers letters from `splittable`, so `picked` is always found */
              fromLabel: picked?.label ?? "",
              tablesToNew: MIN_SECTION_TABLES,
            });
          }}
        />
      ) : (
        source && (
          <p className="text-sm text-gray-700">
            Splitting{" "}
            <span className="font-semibold">Section {source.letter}</span> (
            {source.tables} tables).
          </p>
        )
      )}

      {source && (
        <>
          {/* The stepper and the resulting counts sit together. */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="split-tables-to-new"
                className="text-sm font-semibold text-gray-700"
              >
                Tables in {newSectionLetter}
              </label>
              <div className="w-32">
                <StepperInput
                  id="split-tables-to-new"
                  label="Tables in new section"
                  min={MIN_SECTION_TABLES}
                  max={source.tables - MIN_SECTION_TABLES}
                  value={form.tablesToNew}
                  onChange={(tablesToNew) => onChange({ tablesToNew })}
                />
              </div>
            </div>

            <p className="text-sm text-gray-600" aria-live="polite">
              Section {source.letter}:{" "}
              <span className="font-semibold">
                {source.tables - form.tablesToNew}
              </span>{" "}
              {tablesNoun(source.tables - form.tablesToNew)}
              {" · "}
              Section {newSectionLetter}:{" "}
              <span className="font-semibold">{form.tablesToNew}</span>{" "}
              {tablesNoun(form.tablesToNew)}
            </p>
          </div>

          <TextField
            label={`Section ${source.letter} name`}
            value={form.fromLabel}
            onChange={(fromLabel) => onChange({ fromLabel })}
          />
          <TextField
            label={`New section (${newSectionLetter}) name`}
            value={form.newLabel}
            onChange={(newLabel) => onChange({ newLabel })}
          />
        </>
      )}
    </div>
  );
}
