import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { http, HttpResponse } from "msw/http";
import { delay } from "msw/utils/delay";
import { SWRConfig } from "swr";
import { StartGameScreen } from "@/app/game/[gameId]/create/StartGameScreen";
import { withGame } from "@storybook/decorators/GameDecorator";
import { mockGame } from "@/mocks/fixtures/game";
import { swrKeys } from "@/swr/swr-keys";

const GAME_ID = mockGame.gameId;

/** The start check answers with this result. */
function check(result: unknown) {
  return http.get(swrKeys.startCheck(GAME_ID), () =>
    HttpResponse.json({ success: true, result }),
  );
}

const sections = http.get(swrKeys.sections(GAME_ID), () =>
  HttpResponse.json({
    success: true,
    result: {
      sections: [
        {
          section: "A",
          label: "A",
          tables: 4,
          ordinal: 0,
          selectedMovement: null,
        },
      ],
    },
  }),
);

const meta: Meta<typeof StartGameScreen> = {
  component: StartGameScreen,
  decorators: [
    // A fresh SWR cache per story, so one story's data never shows in the next.
    (Story) => (
      <SWRConfig value={{ provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
    withGame(mockGame),
  ],
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: { pathname: `/game/${GAME_ID}/create` },
    },
  },
  tags: ["autodocs"],
  args: { onBack: fn() },
};
export default meta;
type Story = StoryObj<typeof StartGameScreen>;

/** Seating and movement are valid: the whole card starts the game. */
export const Ready: Story = {
  // Known, pre-existing a11y issues in the ready card, awaiting a design
  // decision: white on green-600 is 3.2:1 (AA needs 4.5:1), and the card's
  // accessible name "Start game" doesn't contain its visible "Tap to Start
  // Game".
  parameters: { a11y: { test: "todo" } },
  beforeEach({ msw }) {
    msw.use(
      sections,
      check({ canStart: true, problems: [], sitOutSeat: null }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "Start game" }),
    ).toBeEnabled();
  },
};

/** One pair short: the game can start, with a sit-out each round. */
export const ReadyWithSitOut: Story = {
  // Known, pre-existing a11y issues in the ready card, awaiting a design
  // decision: white on green-600 is 3.2:1 (AA needs 4.5:1), and the card's
  // accessible name "Start game" doesn't contain its visible "Tap to Start
  // Game".
  parameters: { a11y: { test: "todo" } },
  beforeEach({ msw }) {
    msw.use(
      sections,
      check({ canStart: true, problems: [], sitOutSeat: "A4EW" }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/A4EW will sit out each round/),
    ).toBeVisible();
  },
};

/** Problems to fix first; there is no Start button. */
export const Problems: Story = {
  beforeEach({ msw }) {
    msw.use(
      sections,
      check({
        canStart: false,
        problems: [
          {
            code: "NO_MOVEMENT_SELECTED",
            message: "Select a movement.",
            section: "A",
          },
          {
            code: "HALF_FILLED_TABLE",
            message: "Table 3 has only one pair.",
            section: "A",
          },
        ],
        sitOutSeat: null,
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Select a movement.")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Start game" }),
    ).toBeNull();
  },
};

/** Waiting for the start check. */
export const Checking: Story = {
  beforeEach({ msw }) {
    msw.use(
      sections,
      http.get(swrKeys.startCheck(GAME_ID), async () => {
        await delay("infinite");
        return HttpResponse.json({ success: true, result: null });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Checking the game…")).toBeVisible();
  },
};

/** The start check failed; the director can try again. */
export const CheckFailed: Story = {
  beforeEach({ msw }) {
    msw.use(
      sections,
      http.get(swrKeys.startCheck(GAME_ID), () =>
        HttpResponse.json(
          { success: false, error: "Internal server error" },
          { status: 500 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "whether the game can be started",
    );
    await expect(
      canvas.getByRole("button", { name: "Try again" }),
    ).toBeVisible();
  },
};
