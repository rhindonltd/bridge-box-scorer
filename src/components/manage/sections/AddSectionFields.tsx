"use client";

import TextField from "@/components/common/TextField";
import type { SectionForm, SectionModalSection } from "./section-modal-form";

/**
 * The Add mode's fields in the section modal: a name for the new, empty
 * section. On the first add (a single-section game) it also names the existing
 * section, since the game is about to have two sections to tell apart.
 */
export function AddSectionFields({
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
  const namingBoth = sections.length === 1;
  return (
    <>
      {namingBoth && (
        <TextField
          label={`Existing section (${sections[0].letter})`}
          value={form.existingLabel}
          onChange={(existingLabel) => onChange({ existingLabel })}
        />
      )}
      <TextField
        label={`New section (${newSectionLetter})`}
        value={form.newLabel}
        onChange={(newLabel) => onChange({ newLabel })}
      />
    </>
  );
}
