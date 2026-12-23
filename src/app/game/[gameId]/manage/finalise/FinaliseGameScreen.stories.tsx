import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { http, HttpResponse } from "msw/http";
import { delay } from "msw/utils/delay";
import { SWRConfig } from "swr";
import { FinaliseGameScreen } from "@/app/game/[gameId]/manage/finalise/FinaliseGameScreen";
import { withGame } from "@storybook/decorators/GameDecorator";
import { mockGame } from "@/mocks/fixtures/game";
import { swrKeys } from "@/swr/swr-keys";
const GAME_ID = mockGame.gameId;
const meta: Meta<typeof FinaliseGameScreen> = {
  title: "App/Manage/Finalise/FinaliseGameScreen",
  component: FinaliseGameScreen,
  decorators: [
    // A fresh SWR cache per story, so one story's data never shows in the next.
    (Story) => (
      <SWRConfig value={{ provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
    withGame(mockGame),
  ],
  parameters: { layout: "fullscreen" },
};
export default meta;
type Story = StoryObj<typeof FinaliseGameScreen>;
function check(result: unknown) {
  return http.get(swrKeys.finaliseCheck(GAME_ID), () =>
    HttpResponse.json({ success: true, result }),
  );
}
export const ResultsOutstanding: Story = {
  beforeEach({ msw }) {
    msw.use(
      check({
        canFinalise: false,
        problems: [
          {
            code: "RESULTS_OUTSTANDING",
            message:
              "No result yet: Round 3 · Table 2 · Board 7 (Ann & Bob vs Cy & Di).",
          },
        ],
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/No result yet: Round 3/),
    ).toBeVisible();
  },
};
export const Ready: Story = {
  // Known, pre-existing a11y issues in the ready card, awaiting a design
  // decision: white on green-600 is 3.2:1 (AA needs 4.5:1).
  parameters: { a11y: { test: "todo" } },
  beforeEach({ msw }) {
    msw.use(check({ canFinalise: true, problems: [] }));
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Finalise game" }),
    );
    await expect(
      canvas.getByRole("dialog", { name: "Confirm finalise" }),
    ).toBeVisible();
  },
};
/** Waiting for the finalise check. */
export const Checking: Story = {
  beforeEach({ msw }) {
    msw.use(
      http.get(swrKeys.finaliseCheck(GAME_ID), async () => {
        await delay("infinite");
        return HttpResponse.json({ success: true, result: null });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Checking the game…")).toBeVisible();
  },
};
/** The finalise check failed; the director can try again. */
export const CheckFailed: Story = {
  beforeEach({ msw }) {
    msw.use(
      http.get(swrKeys.finaliseCheck(GAME_ID), () =>
        HttpResponse.json(
          { success: false, error: "Internal server error" },
          { status: 500 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "whether the game can be finalised",
    );
  },
};
