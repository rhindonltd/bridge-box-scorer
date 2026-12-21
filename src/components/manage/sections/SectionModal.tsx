"use client";

import { Fragment, useState } from "react";
import { Dialog, Transition } from "@headlessui/react";
import Button from "@/components/common/Button";
import { PillToggle } from "@/components/common/PillToggle";
import { AddSectionFields } from "./AddSectionFields";
import { SplitSectionFields } from "./SplitSectionFields";
import {
  initialSectionForm,
  sectionModalResult,
  splittableSections,
  type SectionForm,
  type SectionModalMode,
  type SectionModalResult,
  type SectionModalSection,
} from "./section-modal-form";

export type { SectionModalResult, SectionModalSection };

interface Props {
  open: boolean;
  /** Every current section, so Split can target one and show table counts. */
  sections: SectionModalSection[];
  /** The new section's letter, used to prefill/label the new-name field. */
  newSectionLetter: string;
  onConfirm: (result: SectionModalResult) => void;
  onCancel: () => void;
}

/**
 * Add/Split-section modal. A director adding a section chooses between:
 *
 *  - Add: a brand-new empty section alongside the existing ones (the new
 *    section gets a default table count server-side).
 *  - Split: divide an existing section's tables (and the pairs seated at them)
 *    into two, choosing how many tables go to each side.
 *
 * Splitting is only offered when some section has at least 2 tables (you cannot
 * split a single-table section). A single-section game defaults to Split, since
 * "split into sections" is the natural first move and also names the two
 * resulting sections; a multi-section game defaults to Add.
 *
 * Presentational: it owns only its field state and emits the chosen
 * {@link SectionModalResult}; the caller performs the create/split. The form
 * rules live in `section-modal-form.ts`.
 */
export function SectionModal({
  open,
  sections,
  newSectionLetter,
  onConfirm,
  onCancel,
}: Props) {
  const canSplit = splittableSections(sections).length > 0;
  const firstSplit = sections.length === 1;

  const [form, setForm] = useState<SectionForm>(() =>
    initialSectionForm(sections, newSectionLetter),
  );
  const update = (change: Partial<SectionForm>) =>
    setForm((current) => ({ ...current, ...change }));

  // Re-seed the form whenever the modal (re)opens for a different add/split,
  // using the render-time reset pattern (keyed on the inputs) so the fields
  // never show a stale value for a frame.
  const key = `${open}:${newSectionLetter}:${sections
    .map((s) => `${s.letter}${s.tables}`)
    .join(",")}`;
  const [seedKey, setSeedKey] = useState<string | null>(null);
  if (open && seedKey !== key) {
    setSeedKey(key);
    setForm(initialSectionForm(sections, newSectionLetter));
  }
  if (!open && seedKey !== null) {
    setSeedKey(null);
  }

  // Null while the form is incomplete, which keeps the confirm button disabled.
  const result = sectionModalResult(form, sections);
  const fieldProps = { form, onChange: update, sections, newSectionLetter };

  return (
    <Transition show={open} as={Fragment}>
      <Dialog onClose={onCancel} className="relative z-50">
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-150"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-100"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
        </Transition.Child>

        <div className="fixed inset-0 flex items-center justify-center p-4">
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-150"
            enterFrom="opacity-0 scale-95"
            enterTo="opacity-100 scale-100"
            leave="ease-in duration-100"
            leaveFrom="opacity-100 scale-100"
            leaveTo="opacity-0 scale-95"
          >
            <Dialog.Panel className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
              <Dialog.Title className="text-lg font-semibold text-gray-900">
                {firstSplit ? "Split into sections" : "Add a section"}
              </Dialog.Title>

              <div className="mt-4 flex flex-col gap-4">
                {/* The choice between adding and splitting appears whenever a
                    split is possible (some section has 2+ tables). With
                    nothing to split, only the Add fields show. */}
                {canSplit && (
                  <PillToggle<SectionModalMode>
                    name="section-modal-mode"
                    legend="Add or split a section"
                    options={[
                      { value: "add", label: "Add new" },
                      { value: "split", label: "Split existing" },
                    ]}
                    value={form.mode}
                    onChange={(mode) => update({ mode })}
                  />
                )}

                <Dialog.Description className="text-sm text-gray-600">
                  {form.mode === "split"
                    ? "Divide a section’s tables into two. The pairs already seated at the moved tables come across to the new section."
                    : firstSplit
                      ? "Name your existing section and the new one you're adding."
                      : "Add a new, empty section. Give it a name."}
                </Dialog.Description>

                {form.mode === "add" ? (
                  <AddSectionFields {...fieldProps} />
                ) : (
                  <SplitSectionFields {...fieldProps} />
                )}
              </div>

              <div className="mt-6 flex gap-3">
                <Button
                  value="Cancel"
                  onClick={onCancel}
                  bgColour="bg-gray-100"
                  textColour="text-gray-900"
                  hoverColour="hover:bg-gray-200"
                />
                <Button
                  value={form.mode === "add" ? "Add" : "Split"}
                  onClick={() => {
                    /* v8 ignore next -- defensive: the button is disabled
                       while the form is incomplete */
                    if (result) onConfirm(result);
                  }}
                  disabled={!result}
                />
              </div>
            </Dialog.Panel>
          </Transition.Child>
        </div>
      </Dialog>
    </Transition>
  );
}
