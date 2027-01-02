import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { AddSectionFields } from "./AddSectionFields";

const meta = {
  component: AddSectionFields,
  args: {
    form: {
      mode: "add",
      newLabel: "C",
      existingLabel: "",
      splitFrom: "",
      fromLabel: "",
      tablesToNew: 2,
    },
    onChange: fn(),
    sections: [
      { letter: "A", label: "Red", tables: 4 },
      { letter: "B", label: "Blue", tables: 3 },
    ],
    newSectionLetter: "C",
  },
} satisfies Meta<typeof AddSectionFields>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A game with sections already: only the new section needs a name. */
export const NewSectionOnly: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.queryByLabelText(/Existing section/)).toBeNull();
    await userEvent.type(canvas.getByLabelText("New section (C)"), "x");
    await expect(args.onChange).toHaveBeenCalledWith({ newLabel: "Cx" });
  },
};

/** The first add also names the game's existing section. */
export const FirstAdd: Story = {
  args: {
    form: { ...meta.args.form, newLabel: "B", existingLabel: "A" },
    sections: [{ letter: "A", label: "A", tables: 3 }],
    newSectionLetter: "B",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Existing section (A)")).toHaveValue(
      "A",
    );
    await expect(canvas.getByLabelText("New section (B)")).toHaveValue("B");
  },
};
