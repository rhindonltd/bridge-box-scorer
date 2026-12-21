import { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect } from "storybook/test";
import DateField from "./DateField";

const meta: Meta<typeof DateField> = {
  title: "Components/Common/DateField",
  component: DateField,
  tags: ["autodocs"],
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return <DateField {...args} value={value} onChange={setValue} />;
  },
};

export default meta;

type Story = StoryObj<typeof DateField>;

export const Default: Story = {
  args: {
    label: "Date Played",
    value: "2026-01-15",
  },
};

/** Days before `min` are greyed out in the browser's date picker. */
export const WithEarliestDate: Story = {
  args: {
    label: "Event Date",
    value: "2026-01-15",
    min: "2026-01-15",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Event Date")).toHaveAttribute(
      "min",
      "2026-01-15",
    );
  },
};

/** A missing or too-early date after the user tried to continue. */
export const Invalid: Story = {
  args: {
    label: "Event Date",
    value: "",
    invalid: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Event Date")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  },
};
