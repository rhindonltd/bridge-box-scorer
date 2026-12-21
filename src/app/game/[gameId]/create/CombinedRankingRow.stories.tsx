import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { CombinedRankingRow } from "./CombinedRankingRow";

const meta = {
  component: CombinedRankingRow,
  args: {
    combined: true,
    onChange: fn(),
  },
} satisfies Meta<typeof CombinedRankingRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One ranking across all sections. */
export const Combined: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Separate" }));
    await expect(args.onChange).toHaveBeenCalledWith(false);
  },
};

/** Each section ranked on its own. */
export const Separate: Story = {
  args: { combined: false },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Separate" }),
    ).toHaveAttribute("aria-pressed", "true");
  },
};
