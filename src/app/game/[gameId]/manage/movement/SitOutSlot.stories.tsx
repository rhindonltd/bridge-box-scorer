import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { SitOutSlot } from "./SitOutSlot";

const meta = {
  component: SitOutSlot,
  args: {
    names: ["Ann One", "Bob Two"],
    total: 24.5,
  },
} satisfies Meta<typeof SitOutSlot>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No pair is picked yet, so the slot only shows who sits out. */
export const NothingPicked: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button")).toBeDisabled();
    await expect(canvas.getByText("24.50 VP")).toBeVisible();
  },
};

/** A seated pair is picked: tapping the slot gives it the bye. */
export const PairPicked: Story = {
  args: { onGiveBye: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await expect(
      canvas.getByText("Tap to give the bye to the selected pair"),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button"));
    await expect(args.onGiveBye).toHaveBeenCalledTimes(1);
  },
};

/** A pair not yet on the leaderboard has no total to show. */
export const NoTotalYet: Story = {
  args: { total: null },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/VP$/)).toBeNull();
  },
};
