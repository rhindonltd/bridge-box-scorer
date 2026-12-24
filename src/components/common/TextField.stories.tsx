import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn } from "storybook/test";
import TextField from "@/components/common/TextField";

const meta: Meta<typeof TextField> = {
  component: TextField,
  tags: ["autodocs"],
  args: { label: "Event Name", value: "", onChange: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-md p-4">
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof TextField>;

/** Empty: the label doubles as the placeholder. Typing reports each change. */
export const Empty: Story = {
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return (
      <TextField
        {...args}
        value={value}
        onChange={(next) => {
          setValue(next);
          args.onChange(next);
        }}
      />
    );
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByLabelText("Event Name"), "Pairs");
    await expect(canvas.getByLabelText("Event Name")).toHaveValue("Pairs");
    await expect(args.onChange).toHaveBeenLastCalledWith("Pairs");
  },
};

/** Filled in. */
export const Filled: Story = {
  args: { value: "Monday Pairs" },
};

/** A required value is missing after the user tried to continue. */
export const Invalid: Story = {
  args: { invalid: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Event Name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  },
};

/** A password, with a note under it saying one is already saved. */
export const PasswordWithHint: Story = {
  args: {
    label: "BridgeWebs Password",
    type: "password",
    placeholder: "•••••••• (leave blank to keep)",
    autoComplete: "new-password",
    hint: "A password is saved. Leave blank to keep it.",
    hintTone: "success",
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByLabelText("BridgeWebs Password"),
    ).toHaveAccessibleDescription(
      "A password is saved. Leave blank to keep it.",
    );
  },
};
