import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect } from "storybook/test";
import SelectField from "./SelectField";

const options = [
  { label: "IMP (Aggregate)", value: "IMP" },
  { label: "IMP (Victory Points)", value: "IMP_VP" },
  { label: "Point-a-Board", value: "PAB" },
];

const meta = {
  component: SelectField,
  tags: ["autodocs"],
  args: {
    label: "Scoring",
    value: "IMP_VP",
    options,
    onSelect: () => {},
  },
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return (
      <div className="w-80 p-4">
        <SelectField
          {...args}
          value={value}
          onSelect={(v) => setValue(String(v))}
        />
      </div>
    );
  },
} satisfies Meta<typeof SelectField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Label above the dropdown, full width. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const select = canvas.getByLabelText("Scoring");
    await expect(select).toHaveValue("IMP_VP");
    await userEvent.selectOptions(select, "PAB");
    await expect(select).toHaveValue("PAB");
  },
};

/** Label left, dropdown right, for dense forms. */
export const Inline: Story = {
  args: { inline: true },
};

/**
 * Smaller text and tighter side padding, so a long option fits a half-width
 * dropdown on a small phone.
 */
export const Compact: Story = {
  args: { compact: true },
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return (
      <div className="w-48 p-4">
        <SelectField
          {...args}
          value={value}
          onSelect={(v) => setValue(String(v))}
        />
      </div>
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Scoring")).toHaveClass("text-base");
  },
};
