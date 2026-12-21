import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { SubstitutionCard } from "./SubstitutionCard";

const meta = {
  component: SubstitutionCard,
  args: {
    row: {
      seat: "A3NS",
      pair: "Carol May & Dan Fox",
      playedCount: 14,
      missedCount: 10,
      split: false,
      occupants: [
        {
          id: 2,
          pair: "Carol May & Dan Fox",
          boardCount: 14,
          eligible: true,
          isArrivalAnchor: true,
          isMainPair: true,
        },
        {
          id: 1,
          pair: "Eve Adams & Frank Lee",
          boardCount: 10,
          eligible: true,
          isArrivalAnchor: false,
          isMainPair: false,
        },
      ],
    },
    isPairs: true,
    onSave: fn(async () => {}),
  },
} satisfies Meta<typeof SubstitutionCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * One shared line: a Main pair is picked, and the pairs-only warning names who
 * gets the NGS/Masterpoint credit.
 */
export const OneLine: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("note")).toHaveTextContent(
      "Eve Adams & Frank Lee gets no NGS/Masterpoint credit",
    );
    await expect(canvas.getByText("Main")).toBeVisible();
  },
};

/** Two lines: each pair is ranked on its own boards, with no Main pair. */
export const TwoLines: Story = {
  args: {
    row: { ...meta.args.row, split: true },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("Main pair")).toBeNull();
    await expect(canvas.queryByRole("note")).toBeNull();
  },
};

/** A Teams event credits the team, so there is no NGS/Masterpoint warning. */
export const Teams: Story = {
  args: { isPairs: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("note")).toBeNull();
  },
};

/** Picking the other pair as Main saves at once. */
export const ChangeMainPair: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("radio", {
        name: "Make Eve Adams & Frank Lee the main pair",
      }),
    );
    await expect(args.onSave).toHaveBeenCalledWith("A3NS", {
      split: false,
      eligibility: [
        { id: 2, eligible: true },
        { id: 1, eligible: true },
      ],
      mainOccupancyId: 1,
    });
  },
};

/** A failed save rolls the change back and shows the reason. */
export const SaveFailed: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("The game is finalised.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("radio", {
        name: "Make Eve Adams & Frank Lee the main pair",
      }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "The game is finalised.",
    );
    await expect(
      canvas.getByRole("radio", {
        name: "Make Carol May & Dan Fox the main pair",
      }),
    ).toBeChecked();
  },
};
