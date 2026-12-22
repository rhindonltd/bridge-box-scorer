import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { SplitSectionFields } from "./SplitSectionFields";

const meta = {
  component: SplitSectionFields,
  args: {
    form: {
      mode: "split",
      newLabel: "B",
      existingLabel: "A",
      splitFrom: "A",
      fromLabel: "A",
      tablesToNew: 2,
    },
    onChange: fn(),
    sections: [{ letter: "A", label: "A", tables: 8 }],
    newSectionLetter: "B",
  },
} satisfies Meta<typeof SplitSectionFields>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One section to split: it is named, and the table counts are shown. */
export const OneSection: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Splitting/)).toHaveTextContent(
      "Splitting Section A (8 tables).",
    );
    await expect(canvas.getByText(/Section A:/)).toHaveTextContent(
      "Section A: 6 tables · Section B: 2 tables",
    );
  },
};

/** Several sections can be split: a dropdown picks which. */
export const ChooseSection: Story = {
  args: {
    form: { ...meta.args.form, newLabel: "C", splitFrom: "A" },
    sections: [
      { letter: "A", label: "A", tables: 8 },
      { letter: "B", label: "Blue", tables: 6 },
    ],
    newSectionLetter: "C",
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.selectOptions(
      canvas.getByLabelText("Section to split"),
      "B",
    );
    await expect(args.onChange).toHaveBeenCalledWith({
      splitFrom: "B",
      fromLabel: "Blue",
      tablesToNew: 2,
    });
  },
};

/** Renaming the section being split. */
export const RenameSource: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByLabelText("Section A name"), "x");
    await expect(args.onChange).toHaveBeenCalledWith({ fromLabel: "Ax" });
  },
};
