import { MIN_SECTION_TABLES, canSplitSection } from "@/model/section";

/** A section the modal can act on. */
export interface SectionModalSection {
  letter: string;
  label: string;
  tables: number;
}

/** Result of confirming the modal. A discriminated union over the two modes. */
export type SectionModalResult =
  | {
      /** Add a brand-new (empty) section alongside the existing ones. */
      mode: "add";
      /** Label for the section being added. */
      newLabel: string;
      /**
       * Label for the pre-existing section. Only present on the first add
       * (1 → 2 sections), which also names the previously-unnamed section.
       */
      existingLabel?: string;
    }
  | {
      /** Split an existing section into two. */
      mode: "split";
      /** The section being split (its letter). */
      from: string;
      /** How many of the source's tables move into the new section. */
      tablesToNewSection: number;
      /** Label for the new section. */
      newLabel: string;
      /** Label (re)applied to the source section. */
      fromLabel: string;
    };

export type SectionModalMode = "add" | "split";

/** Everything the director has typed or picked in the modal. */
export interface SectionForm {
  mode: SectionModalMode;
  /** Name of the section being added (both modes). */
  newLabel: string;
  /** Add mode, first add only: the new name for the existing section. */
  existingLabel: string;
  /** Split mode: the letter of the section being split. */
  splitFrom: string;
  /** Split mode: the (re)name for the section being split. */
  fromLabel: string;
  /** Split mode: how many tables move to the new section. */
  tablesToNew: number;
}

/** The sections that have enough tables to be split in two. */
export function splittableSections(
  sections: SectionModalSection[],
): SectionModalSection[] {
  return sections.filter((s) => canSplitSection(s.tables));
}

/**
 * The modal's first state. A single-section game defaults to Split, since
 * "split into sections" is the natural first move and also names the two
 * resulting sections; a multi-section game defaults to Add. Split targets the
 * first section that can be split.
 */
export function initialSectionForm(
  sections: SectionModalSection[],
  newSectionLetter: string,
): SectionForm {
  const firstSplittable = splittableSections(sections)[0];
  const firstSplit = sections.length === 1;
  return {
    mode: firstSplit && firstSplittable ? "split" : "add",
    newLabel: newSectionLetter,
    existingLabel: firstSplit ? sections[0].label : "",
    splitFrom: firstSplittable?.letter ?? "",
    fromLabel: firstSplittable?.label ?? "",
    tablesToNew: MIN_SECTION_TABLES,
  };
}

/**
 * The change to make, or null while the form is incomplete (a blank name, or a
 * split that would leave either side below the minimum table count). Names are
 * trimmed. `existingLabel` is only sent on the first add, which names both
 * sections.
 */
export function sectionModalResult(
  form: SectionForm,
  sections: SectionModalSection[],
): SectionModalResult | null {
  const newLabel = form.newLabel.trim();
  if (!newLabel) return null;

  if (form.mode === "add") {
    if (sections.length !== 1) return { mode: "add", newLabel };
    const existingLabel = form.existingLabel.trim();
    return existingLabel ? { mode: "add", newLabel, existingLabel } : null;
  }

  const source = splittableSections(sections).find(
    (s) => s.letter === form.splitFrom,
  );
  const fromLabel = form.fromLabel.trim();
  if (
    !source ||
    !fromLabel ||
    form.tablesToNew < MIN_SECTION_TABLES ||
    form.tablesToNew > source.tables - MIN_SECTION_TABLES
  ) {
    return null;
  }
  return {
    mode: "split",
    from: source.letter,
    tablesToNewSection: form.tablesToNew,
    newLabel,
    fromLabel,
  };
}
