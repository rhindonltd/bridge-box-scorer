import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { GameCheckStatus } from "@/components/game/GameCheckStatus";

const meta: Meta<typeof GameCheckStatus> = {
  component: GameCheckStatus,
  tags: ["autodocs"],
  args: { action: "started", onRetry: fn() },
};
export default meta;
type Story = StoryObj<typeof GameCheckStatus>;

/** The Bridge Box is still answering whether the game can start. */
export const Checking: Story = {
  args: { state: "checking" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Checking the game…")).toBeVisible();
  },
};

/** The check failed (e.g. the device lost its connection); it can be retried. */
export const Failed: Story = {
  args: { state: "failed" },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "whether the game can be started",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};
