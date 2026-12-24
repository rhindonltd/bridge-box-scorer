import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import Button from "@/components/common/Button";

const meta: Meta<typeof Button> = {
  component: Button,
  tags: ["autodocs"],
  args: { onClick: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-md p-4">
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof Button>;

/** The screen's main action. */
export const Primary: Story = {
  args: { children: "Continue" },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(args.onClick).toHaveBeenCalled();
  },
};

/** A neutral alternative: Cancel, Back, Done. */
export const Secondary: Story = {
  args: { variant: "secondary", children: "Cancel" },
};

/** An action that destroys something. */
export const Danger: Story = {
  args: { variant: "danger", children: "Delete Game" },
};

/** A cautious exit that loses nothing. */
export const DangerSoft: Story = {
  args: { variant: "dangerSoft", children: "Sign Out" },
};

/** Not available yet: faded, and a press does nothing. */
export const Disabled: Story = {
  args: { disabled: true, children: "Continue" },
  play: async ({ canvas, args }) => {
    await expect(
      canvas.getByRole("button", { name: "Continue" }),
    ).toBeDisabled();
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};

/** Side by side, as in a dialog's footer. */
export const Pair: Story = {
  render: (args) => (
    <div className="flex gap-3">
      <Button {...args} variant="secondary">
        Cancel
      </Button>
      <Button {...args}>Add</Button>
    </div>
  ),
};
