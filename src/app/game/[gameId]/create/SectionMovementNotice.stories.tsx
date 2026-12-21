import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { SectionMovementNotice } from "./SectionMovementNotice";

const meta = {
  component: SectionMovementNotice,
  args: {
    mismatch: false,
    movementName: "Mitchell, 4 tables, 2 boards a round",
  },
} satisfies Meta<typeof SectionMovementNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The chosen movement fits: its name is shown. */
export const MovementChosen: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Mitchell, 4 tables, 2 boards a round"),
    ).toBeVisible();
  },
};

/** The section was resized away from its movement: a warning replaces it. */
export const MovementNoLongerFits: Story = {
  args: { mismatch: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "no longer fits its table count",
    );
    await expect(canvas.queryByText(/Mitchell/)).toBeNull();
  },
};

/** No movement chosen yet (or its name is still loading): nothing is shown. */
export const NoMovement: Story = {
  args: { movementName: null },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("status")).toBeNull();
    await expect(canvas.queryByText("Movement:")).toBeNull();
  },
};
