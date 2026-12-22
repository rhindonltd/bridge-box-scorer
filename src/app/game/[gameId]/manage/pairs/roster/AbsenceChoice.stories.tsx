import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { AbsenceChoice } from "./AbsenceChoice";

const meta = {
  component: AbsenceChoice,
  args: {
    row: {
      seat: "A3EW",
      kind: "WITHDRAWN",
      pair: "Carol May & Dan Fox",
      round: 3,
      treatment: "AVERAGE",
      missedBoards: 6,
    },
    label: "3EW",
    onSetTreatment: fn(async () => {}),
  },
} satisfies Meta<typeof AbsenceChoice>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The default: AVE− for the pair, AVE+ for its opponents. */
export const Average: Story = {};

/** Choosing Remove saves at once and explains the effect. */
export const Removed: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByLabelText("Remove"));
    await expect(args.onSetTreatment).toHaveBeenCalledWith("A3EW", "REMOVED");
    await expect(canvas.getByText(/taken out of the movement/)).toBeVisible();
  },
};

/** A seat nobody has filled: only the opponents are scored. */
export const EmptySeat: Story = {
  args: {
    row: {
      seat: "A2NS",
      kind: "EMPTY",
      pair: null,
      round: null,
      treatment: "AVERAGE",
      missedBoards: 4,
    },
    label: "2NS",
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Its opponents get AVE+ on each board they can't play."),
    ).toBeVisible();
  },
};

/** A failed save puts the old choice back and shows the reason. */
export const SaveFailed: Story = {
  args: {
    onSetTreatment: fn(async () => {
      throw new Error("The game is finalised.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText("Remove"));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "The game is finalised.",
    );
    await expect(canvas.getByLabelText("AVE− / AVE+")).toBeChecked();
  },
};
