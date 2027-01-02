import { describe, it, expect } from "vitest";
import {
  initialSectionForm,
  sectionModalResult,
  splittableSections,
  type SectionForm,
} from "./section-modal-form";

const A8 = { letter: "A", label: "A", tables: 8 };
const B3 = { letter: "B", label: "Blue", tables: 3 };
const C4 = { letter: "C", label: "C", tables: 4 };

describe("splittableSections", () => {
  it("keeps only sections with enough tables to divide", () => {
    expect(splittableSections([A8, B3, C4])).toEqual([A8, C4]);
  });
});

describe("initialSectionForm", () => {
  it("starts a single-section game on Split, naming both sides", () => {
    expect(initialSectionForm([A8], "B")).toEqual({
      mode: "split",
      newLabel: "B",
      existingLabel: "A",
      splitFrom: "A",
      fromLabel: "A",
      tablesToNew: 2,
    });
  });

  it("starts a single section too small to split on Add", () => {
    expect(initialSectionForm([B3], "C").mode).toBe("add");
  });

  it("starts a multi-section game on Add, targeting the first splittable section", () => {
    const form = initialSectionForm([B3, C4], "D");
    expect(form.mode).toBe("add");
    expect(form.existingLabel).toBe("");
    expect(form.splitFrom).toBe("C");
  });

  it("has nothing to split from when no section can be split", () => {
    const form = initialSectionForm([B3, B3], "C");
    expect(form.splitFrom).toBe("");
    expect(form.fromLabel).toBe("");
  });
});

describe("sectionModalResult", () => {
  const form = (change: Partial<SectionForm>): SectionForm => ({
    mode: "add",
    newLabel: "New",
    existingLabel: "",
    splitFrom: "A",
    fromLabel: "Old",
    tablesToNew: 3,
    ...change,
  });

  it("adds a section, trimming its name", () => {
    expect(sectionModalResult(form({ newLabel: "  Blue " }), [A8, C4])).toEqual(
      { mode: "add", newLabel: "Blue" },
    );
  });

  it("needs a name for the new section", () => {
    expect(sectionModalResult(form({ newLabel: "  " }), [A8, C4])).toBeNull();
  });

  it("names the existing section on the first add, and needs that name", () => {
    expect(sectionModalResult(form({ existingLabel: " Red " }), [A8])).toEqual({
      mode: "add",
      newLabel: "New",
      existingLabel: "Red",
    });
    expect(sectionModalResult(form({ existingLabel: "" }), [A8])).toBeNull();
  });

  it("splits a section, moving the chosen number of tables", () => {
    expect(
      sectionModalResult(form({ mode: "split", fromLabel: " Red " }), [A8]),
    ).toEqual({
      mode: "split",
      from: "A",
      tablesToNewSection: 3,
      newLabel: "New",
      fromLabel: "Red",
    });
  });

  it("refuses a split that leaves either side below the minimum", () => {
    const split = (tablesToNew: number) =>
      sectionModalResult(form({ mode: "split", tablesToNew }), [A8]);
    expect(split(1)).toBeNull();
    expect(split(6)).not.toBeNull();
    expect(split(7)).toBeNull();
  });

  it("refuses a split with no name for the source, or no source", () => {
    expect(
      sectionModalResult(form({ mode: "split", fromLabel: "" }), [A8]),
    ).toBeNull();
    expect(
      sectionModalResult(form({ mode: "split", splitFrom: "B" }), [A8, B3]),
    ).toBeNull();
  });
});
