import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { useState } from "react";
import { StepperInput } from "./StepperInput";

/** Holds the value in state, as a real form does. */
function Controlled(props: React.ComponentProps<typeof StepperInput>) {
  const [value, setValue] = useState(props.value);
  return (
    <div className="w-40 p-4">
      <StepperInput
        {...props}
        value={value}
        onChange={(v) => {
          setValue(v);
          props.onChange(v);
        }}
      />
    </div>
  );
}

const meta = {
  component: StepperInput,
  render: (args) => <Controlled {...args} />,
  args: { label: "Rounds", value: 3, min: 1, max: 7, onChange: fn() },
} satisfies Meta<typeof StepperInput>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The −/+ buttons change the value by one, within the range. */
export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByLabelText("Increase Rounds"));
    await expect(canvas.getByLabelText("Rounds")).toHaveValue(4);
    await expect(args.onChange).toHaveBeenLastCalledWith(4);
  },
};

/** At the top of the range the + button is disabled. */
export const AtMaximum: Story = {
  args: { value: 7 },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Increase Rounds")).toBeDisabled();
    await expect(canvas.getByLabelText("Decrease Rounds")).toBeEnabled();
  },
};

/** Excluded values are stepped over: from 3, + skips 4 and 5 and lands on 6. */
export const WithExcludedValues: Story = {
  args: { excluded: [4, 5] },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByLabelText("Increase Rounds"));
    await expect(canvas.getByLabelText("Rounds")).toHaveValue(6);
    await expect(args.onChange).toHaveBeenLastCalledWith(6);
  },
};

/** With every higher value excluded, the + button is disabled. */
export const OnlyExcludedValuesAbove: Story = {
  args: { value: 5, excluded: [6, 7] },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Increase Rounds")).toBeDisabled();
  },
};

/** Read-only: the value shows, with no −/+ buttons. */
export const ReadOnly: Story = {
  args: { readOnly: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Rounds")).toHaveAttribute("readonly");
    await expect(
      canvas.queryByLabelText("Increase Rounds"),
    ).not.toBeInTheDocument();
  },
};

/**
 * A wide field shows its unit (here "s") inside the box, after the digits.
 */
export const WithUnit: Story = {
  args: { label: "Seconds", value: 30, min: 0, max: 45, step: 15, suffix: "s" },
  render: (args) => (
    <div className="w-56">
      <StepperInput {...args} />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("s")).toBeVisible();
  },
};

/**
 * On a narrow field (two side by side on a small phone) the digits keep their
 * room: the unit is hidden (the screen labels it beside the field) and the
 * −/+ buttons narrow.
 */
export const NarrowWithUnit: Story = {
  args: { label: "Seconds", value: 30, min: 0, max: 45, step: 15, suffix: "s" },
  render: (args) => (
    <div className="w-[7.5rem]">
      <StepperInput {...args} />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("s")).not.toBeVisible();
    const field = canvas.getByLabelText("Seconds");
    await expect(field).toHaveValue(30);
    // The field is wide enough for the two digits.
    await expect(field.clientWidth).toBeGreaterThan(30);
  },
};
