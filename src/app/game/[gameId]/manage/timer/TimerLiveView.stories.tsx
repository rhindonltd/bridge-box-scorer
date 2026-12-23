import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { TimerLiveView } from "@/app/game/[gameId]/manage/timer/TimerLiveView";
import { withGame } from "@storybook/decorators/GameDecorator";
import { mockGame } from "@/mocks/fixtures/game";

const meta: Meta<typeof TimerLiveView> = {
  title: "App/Manage/Game/Timer/TimerLiveView",
  component: TimerLiveView,
  decorators: [withGame(mockGame)],
  parameters: { layout: "fullscreen" },
  tags: ["autodocs"],
  args: {
    adjustApplyToFuture: false,
    onStart: fn(),
    onPause: fn(),
    onNext: fn(),
    onPrevious: fn(),
    onAdjustTime: fn(),
    onAdjustApplyToFutureChange: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof TimerLiveView>;

export const Running: Story = {
  args: {
    timer: {
      isRunning: true,
      phase: "play",
      remaining: 345,
      round: 3,
      projectedEndDate: new Date(Date.now() + 3600000),
    },
  },
};

export const Paused: Story = {
  args: {
    timer: {
      isRunning: false,
      phase: "play",
      remaining: 180,
      round: 5,
      // A paused (but not finished) timer still has a projected finish time,
      // computed from the remaining session, so "Live End" is shown.
      projectedEndDate: new Date(Date.now() + 2400000),
    },
  },
};

/**
 * The Bridge Box restarted after the round's play ran out, so the server
 * paused the timer at 0:00 and says why. Start moves on to the next phase.
 */
export const PausedByRestart: Story = {
  args: {
    timer: {
      isRunning: false,
      phase: "play",
      remaining: 0,
      round: 3,
      projectedEndDate: new Date(Date.now() + 3000000),
      pausedByRestart: true,
    },
  },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "The Bridge Box restarted after this phase ran out, so the timer is paused.",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Start" }));
    await expect(args.onStart).toHaveBeenCalled();
  },
};

export const Finished: Story = {
  args: {
    timer: {
      isRunning: false,
      phase: "finished",
      remaining: 0,
      round: 8,
      projectedEndDate: null,
    },
  },
};
