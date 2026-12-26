import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { SwissSetupForm } from "./SwissSetupForm";

const meta = {
  component: SwissSetupForm,
  args: { tables: 6, saving: false, onConfirm: fn() },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-screen flex-col">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SwissSetupForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A new Swiss section: a bye every round, confirmed with no odd plan. */
export const NewSection: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Select Movement" }),
    );
    await expect(args.onConfirm).toHaveBeenCalledWith({
      tables: 6,
      rounds: 7,
      boardsPerRound: 7,
    });
  },
};

/** Choosing half matches for one round sends the whole per-round plan. */
export const HalfMatchesChosen: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("radio", { name: "Half matches for round 2" }),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Select Movement" }),
    );
    await expect(args.onConfirm).toHaveBeenCalledWith({
      tables: 6,
      rounds: 7,
      boardsPerRound: 7,
      oddHandling: "HALF_MATCHES",
      oddRoundPlan: ["BYE", "HALF_MATCHES", "BYE", "BYE", "BYE", "BYE", "BYE"],
    });
  },
};

/** An existing half-match plan is shown as it was saved. */
export const ExistingPlan: Story = {
  args: {
    initial: {
      tables: 6,
      rounds: 3,
      boardsPerRound: 4,
      oddHandling: "HALF_MATCHES",
      oddRoundPlan: ["HALF_MATCHES", "BYE", "HALF_MATCHES"],
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("radio", { name: "Half matches for round 3" }),
    ).toBeChecked();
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
