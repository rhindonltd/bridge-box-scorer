import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { TimerConfigView } from "@/app/game/[gameId]/manage/timer/TimerConfigView";
import { withGame } from "@storybook/decorators/GameDecorator";
import { mockGame } from "@/mocks/fixtures/game";

const meta: Meta<typeof TimerConfigView> = {
  title: "App/Manage/Game/Timer/TimerConfigView",
  component: TimerConfigView,
  decorators: [withGame(mockGame)],
  parameters: { layout: "fullscreen" },
  tags: ["autodocs"],
  args: {
    breakProblems: [],
    onConfigChange: fn(),
    onAddBreak: fn(),
    onRemoveBreak: fn(),
    onBreakChange: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof TimerConfigView>;

const config = {
  boardsPerRound: 3,
  totalRounds: 8,
  playMinutes: 2,
  playSeconds: 0,
  moveMinutes: 1,
  moveSeconds: 30,
  timingMode: "perRound" as const,
  warningSeconds: 60,
  breaks: [],
};

export const Default: Story = {
  args: {
    config,
    sessionLength: "26m 30s",
    previewEnd: "20:26",
  },
};

export const WithBreak: Story = {
  args: {
    config: {
      ...config,
      breaks: [
        {
          afterRound: 4,
          mode: "duration",
          durationMinutes: 10,
          resumeAt: "",
        },
      ],
    },
    sessionLength: "36m 30s",
    previewEnd: "20:36",
  },
};

export const Embedded: Story = {
  args: {
    config,
    sessionLength: "26m 30s",
    previewEnd: "20:26",
    embedded: true,
  },
};

/**
 * Embedded with the section pills as a sticky header. The pills bar stays fixed
 * at the top of the surrounding scroll container while the config body scrolls
 * beneath it. The decorator mimics the setup flow's single scroll region
 * (GamePageLayout's ScrollableContent) in a short, bounded box.
 */
export const EmbeddedWithPinnedPills: Story = {
  args: {
    config,
    sessionLength: "26m 30s",
    previewEnd: "20:26",
    embedded: true,
    lockedStructure: true,
    headerSlot: (
      <div className="flex gap-2">
        <span className="rounded-full bg-blue-600 px-3 py-1 text-sm font-medium text-white">
          Section A
        </span>
        <span className="rounded-full bg-gray-200 px-3 py-1 text-sm font-medium text-gray-700">
          Split into sections
        </span>
      </div>
    ),
  },
  decorators: [
    (Story) => (
      <div className="h-[420px] overflow-y-auto border border-gray-300">
        <Story />
      </div>
    ),
  ],
};

/** Rounds and boards/round are derived from the movement, shown read-only. */
export const LockedStructure: Story = {
  args: {
    config,
    sessionLength: "26m 30s",
    previewEnd: "20:26",
    lockedStructure: true,
  },
};

/** No movement selected for the section: config disabled with a prompt. */
export const NoMovement: Story = {
  args: {
    config,
    sessionLength: "26m 30s",
    previewEnd: "20:26",
    noMovement: true,
  },
};

/**
 * Two breaks: each break's round stepper skips the round the other one uses,
 * because only one break can follow a round. From round 2, + on the first
 * break jumps over round 3 (the second break's) to round 4.
 */
export const TwoBreaks: Story = {
  args: {
    config: {
      ...config,
      breaks: [
        { afterRound: 2, mode: "duration", durationMinutes: 10, resumeAt: "" },
        { afterRound: 3, mode: "duration", durationMinutes: 5, resumeAt: "" },
      ],
    },
    sessionLength: "41m 30s",
    previewEnd: "20:41",
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByLabelText("Increase Break 1 after round"),
    );
    await expect(args.onBreakChange).toHaveBeenCalledWith(0, "afterRound", 4);
    // The second break's − would land on the first break's round 2, so it
    // steps on to round 1.
    await userEvent.click(
      canvas.getByLabelText("Decrease Break 2 after round"),
    );
    await expect(args.onBreakChange).toHaveBeenCalledWith(1, "afterRound", 1);
  },
};

/**
 * Every round already has a break (three rounds: breaks can follow rounds 1
 * and 2), so no more can be added.
 */
export const EveryRoundHasABreak: Story = {
  args: {
    config: {
      ...config,
      totalRounds: 3,
      breaks: [
        { afterRound: 1, mode: "duration", durationMinutes: 10, resumeAt: "" },
        { afterRound: 2, mode: "duration", durationMinutes: 10, resumeAt: "" },
      ],
    },
    sessionLength: "29m 30s",
    previewEnd: "20:29",
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "+ Add break" }),
    ).toBeDisabled();
    // Neither round stepper can move: the only other round is taken.
    await expect(
      canvas.getByLabelText("Increase Break 1 after round"),
    ).toBeDisabled();
    await expect(
      canvas.getByLabelText("Decrease Break 2 after round"),
    ).toBeDisabled();
  },
};
