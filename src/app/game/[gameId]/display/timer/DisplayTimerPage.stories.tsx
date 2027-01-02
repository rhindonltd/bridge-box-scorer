import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { DisplayTimerPage } from "@/app/game/[gameId]/display/timer/DisplayTimerPage";

const meta: Meta<typeof DisplayTimerPage> = {
  title: "App/Display/Game/Timer/DisplayTimerPage",
  component: DisplayTimerPage,
  parameters: {
    layout: "fullscreen",
    // Room displays come in many shapes; the screen-size stories use these.
    viewport: {
      options: {
        tv: { name: "TV 16:9", styles: { width: "1280px", height: "720px" } },
        projector: {
          name: "Projector 4:3",
          styles: { width: "1024px", height: "768px" },
        },
        portraitTablet: {
          name: "Tablet, portrait",
          styles: { width: "768px", height: "1024px" },
        },
        ultraWide: {
          name: "Ultra-wide 21:9",
          styles: { width: "2560px", height: "1080px" },
        },
      },
    },
  },
  tags: ["autodocs"],
};

export default meta;

type Story = StoryObj<typeof DisplayTimerPage>;

const projectedEnd = new Date();
projectedEnd.setMinutes(projectedEnd.getMinutes() + 2);

const getProjectedEnd = (seconds: number) =>
  new Date(Date.now() + seconds * 1000);
/** Fails when two boxes overlap vertically. */
function expectAbove(upper: Element, lower: Element) {
  return expect(upper.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    lower.getBoundingClientRect().top,
  );
}
/** Fails unless the box sits in the vertical middle of the screen. */
function expectVerticallyCentred(element: Element) {
  const { top, bottom } = element.getBoundingClientRect();
  return expect(
    Math.abs((top + bottom) / 2 - window.innerHeight / 2),
  ).toBeLessThanOrEqual(2);
}

export const Running: Story = {
  args: {
    title: "Round 3 of 6",
    remaining: 125,
    phase: "play",
    isRunning: true,
    projectedEndDate: projectedEnd,
  },
};

export const Paused: Story = {
  args: {
    title: "Round 3 of 6",
    remaining: 125,
    phase: "play",
    isRunning: false,
    projectedEndDate: projectedEnd,
  },
};

export const LastMinute: Story = {
  args: {
    title: "Round 3 of 6",
    remaining: 45,
    phase: "play",
    isRunning: true,
    projectedEndDate: getProjectedEnd(45),
  },
};

export const LastMinutePaused: Story = {
  args: {
    title: "Round 3 of 6",
    remaining: 45,
    phase: "play",
    isRunning: false,
    projectedEndDate: getProjectedEnd(45),
  },
};

export const Finished: Story = {
  args: {
    title: "",
    remaining: 0,
    phase: "finished",
    isRunning: false,
    projectedEndDate: new Date(),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Session complete",
    );
    await expectVerticallyCentred(canvas.getByRole("status"));
    await expect(canvas.queryByRole("timer")).toBeNull();
  },
};

export const Move: Story = {
  args: {
    title: "Move for Round 3",
    remaining: 75,
    phase: "move",
    isRunning: true,
    projectedEndDate: getProjectedEnd(75),
  },
};

export const MoveAlmostComplete: Story = {
  args: {
    title: "Move for Round 3",
    remaining: 10,
    phase: "move",
    isRunning: true,
    projectedEndDate: getProjectedEnd(10),
  },
};

export const MovePaused: Story = {
  args: {
    title: "Move for Round 3",
    remaining: 42,
    phase: "move",
    isRunning: false,
    projectedEndDate: getProjectedEnd(42),
  },
};

export const Break: Story = {
  args: {
    title: "Break",
    remaining: 600,
    phase: "break",
    isRunning: true,
    // The next round starts when the break ends; the session ends later.
    nextRoundStartDate: getProjectedEnd(600),
    projectedEndDate: getProjectedEnd(600 + 3 * 45 * 60),
  },
};
export const BreakPaused: Story = {
  args: {
    title: "Break",
    remaining: 420,
    phase: "break",
    isRunning: false,
    nextRoundStartDate: getProjectedEnd(420),
    projectedEndDate: getProjectedEnd(420 + 3 * 45 * 60),
  },
};
/** A Swiss break: the move to the new draw's tables follows it, so the next
 * round starts five minutes after the break ends. */
export const SwissBreak: Story = {
  args: {
    title: "Break",
    remaining: 600,
    phase: "break",
    isRunning: true,
    nextRoundStartDate: getProjectedEnd(600 + 5 * 60),
    projectedEndDate: getProjectedEnd(600 + 5 * 60 + 42 * 60),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Next round starts at/)).toBeVisible();
    await expect(canvas.getByText(/Projected end:/)).toBeVisible();
  },
};
/** A Swiss round has ended and the next draw is not accepted yet: no countdown
 * and no projected end. */
export const AwaitingDraw: Story = {
  args: {
    title: "",
    remaining: 0,
    phase: "awaitingDraw",
    isRunning: false,
    projectedEndDate: null,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "The director is drawing the next round",
    );
    await expectVerticallyCentred(canvas.getByRole("status"));
    await expect(canvas.queryByText(/Projected end/)).toBeNull();
  },
};

/**
 * A paused break: the tallest header (tea cup, title and next-round line) and
 * the fullest footer (PAUSED and the projected end). The header, clock and
 * footer must not overlap on any screen shape.
 */
const tallestScreen: Story = {
  args: {
    title: "Break",
    remaining: 600,
    phase: "break",
    isRunning: false,
    nextRoundStartDate: getProjectedEnd(600),
    projectedEndDate: getProjectedEnd(600 + 3 * 45 * 60),
  },
  play: async ({ canvas }) => {
    const clock = canvas.getByRole("timer");
    await expectVerticallyCentred(clock);
    await expectAbove(canvas.getByText(/Next round starts at/), clock);
    await expectAbove(clock, canvas.getByText("PAUSED"));
    await expectAbove(
      canvas.getByText("PAUSED"),
      canvas.getByText(/Projected end:/),
    );
  },
};

export const BreakOnTv: Story = {
  ...tallestScreen,
  globals: { viewport: { value: "tv" } },
};
export const BreakOnProjector: Story = {
  ...tallestScreen,
  globals: { viewport: { value: "projector" } },
};
export const BreakOnPortraitTablet: Story = {
  ...tallestScreen,
  globals: { viewport: { value: "portraitTablet" } },
};
export const BreakOnUltraWide: Story = {
  ...tallestScreen,
  globals: { viewport: { value: "ultraWide" } },
};
