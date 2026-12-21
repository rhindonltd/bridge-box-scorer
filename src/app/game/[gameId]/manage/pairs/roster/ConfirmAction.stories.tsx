import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { ConfirmAction } from "./ConfirmAction";

const meta = {
  component: ConfirmAction,
  args: {
    label: "Mark without standing",
    confirm: "Mark without standing? They'll play on but won't be ranked.",
    run: fn(async () => {}),
  },
} satisfies Meta<typeof ConfirmAction>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before the tap: just the action button. */
export const Idle: Story = {};

/** A destructive action is styled red. */
export const Danger: Story = {
  args: {
    label: "Withdraw this pair",
    confirm:
      "Withdraw? They won't play any more boards from the round they're on.",
    danger: true,
  },
};

/** Tapping asks first; Confirm runs the action and closes the question. */
export const Confirmed: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Mark without standing" }),
    );
    await expect(canvas.getByText(args.confirm)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Confirm" }));
    await expect(args.run).toHaveBeenCalledOnce();
    await expect(
      await canvas.findByRole("button", { name: "Mark without standing" }),
    ).toBeVisible();
  },
};

/** Cancel backs out without running the action. */
export const Cancelled: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Mark without standing" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(args.run).not.toHaveBeenCalled();
  },
};

/** A failed action keeps the question open and shows the server's reason. */
export const Failed: Story = {
  args: {
    run: fn(async () => {
      throw new Error("The game is finalised.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Mark without standing" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Confirm" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "The game is finalised.",
    );
  },
};
