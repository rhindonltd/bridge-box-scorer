import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { SwissTeamsSetupForm } from "./SwissTeamsSetupForm";

const meta = {
  component: SwissTeamsSetupForm,
  args: { teams: 6, saving: false, onConfirm: fn() },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-screen flex-col">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SwissTeamsSetupForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An even field: no odd-team plan is sent. */
export const EvenField: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Select Movement" }),
    );
    await expect(args.onConfirm).toHaveBeenCalledWith({
      teams: 6,
      rounds: 7,
      boardsPerRound: 6,
    });
  },
};

/** An odd field with a short triple in round 1. */
export const OddFieldWithTriple: Story = {
  args: { teams: 5 },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("radio", { name: "Short for round 1" }),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Select Movement" }),
    );
    await expect(args.onConfirm).toHaveBeenCalledWith({
      teams: 5,
      rounds: 7,
      boardsPerRound: 6,
      oddHandling: "TRIPLE",
      oddRoundPlan: ["SHORT", "BYE", "BYE", "BYE", "BYE", "BYE", "BYE"],
    });
  },
};

/** A long triple on one round alone cannot be played, so confirming is blocked. */
export const UnpairedLongTriple: Story = {
  args: { teams: 5 },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("radio", { name: "Long for round 1" }),
    );
    await expect(
      canvas.getByRole("button", { name: "Select Movement" }),
    ).toBeDisabled();
  },
};

/** While the movement is saving the confirm button is disabled. */
export const Saving: Story = {
  args: { saving: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Saving…" }),
    ).toBeDisabled();
  },
};
