import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { RevealCodePanel } from "./RevealCodePanel";

const codePanel = () => (
  <div className="rounded-lg border border-gray-300 bg-gray-100 p-4 text-center font-mono text-2xl tracking-widest">
    WXYZ
  </div>
);

const meta = {
  component: RevealCodePanel,
  args: {
    buttonLabel: "Move to a new device",
    instructions:
      "Device lost or broken? Give this code to the pair to enter on their new device.",
    variant: "secondary",
    renderPanel: fn(codePanel),
  },
} satisfies Meta<typeof RevealCodePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Closed: no code has been built yet. */
export const Closed: Story = {
  play: async ({ args }) => {
    await expect(args.renderPanel).not.toHaveBeenCalled();
  },
};

/** The blue primary style, used for "Reinstate on a device". */
export const Primary: Story = {
  args: {
    buttonLabel: "Reinstate on a device",
    instructions:
      "On the returning pair’s device, enter this code to bring them back in.",
    variant: "primary",
  },
};

/** Tapping the button shows the instructions and the code. */
export const Revealed: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Move to a new device" }),
    );
    await expect(canvas.getByText("WXYZ")).toBeVisible();
    await expect(canvas.getByText(/Device lost or broken/)).toBeVisible();
    await expect(args.renderPanel).toHaveBeenCalled();
  },
};
