import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw/http";
import { expect, fn, waitFor } from "storybook/test";
import { SWRConfig } from "swr";
import { withGame } from "@storybook/decorators/GameDecorator";
import { EditEventDetailsPage } from "./EditEventDetailsPage";
import { mockGame } from "@/mocks/fixtures/game";
import { swrKeys } from "@/swr/swr-keys";

const GAME_ID = mockGame.gameId;
const BRIDGEWEBS_EVENTS = "/api/games/bridgewebs/events";

const meta = {
  component: EditEventDetailsPage,
  tags: ["autodocs"],
  args: { onDone: fn() },
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: { pathname: `/game/${GAME_ID}/create` },
    },
  },
  decorators: [
    // Stories share one page, and with it SWR's cache: give each its own.
    (Story) => (
      <SWRConfig value={{ provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
} satisfies Meta<typeof EditEventDetailsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const noBridgewebs = http.get(BRIDGEWEBS_EVENTS, () =>
  HttpResponse.json({ result: { configured: false, events: [] } }),
);

const bridgewebsEvents = http.get(BRIDGEWEBS_EVENTS, () =>
  HttpResponse.json({
    result: {
      configured: true,
      events: [
        { id: "1", title: "Monday Duplicate" },
        { id: "2", title: "Afternoon Teams" },
      ],
    },
  }),
);

const sectionsWith = (selectedMovement: unknown) =>
  http.get(swrKeys.sections(GAME_ID), () =>
    HttpResponse.json({
      result: {
        sections: [
          {
            section: "A",
            label: "A",
            tables: 5,
            ordinal: 0,
            selectedMovement,
          },
        ],
      },
    }),
  );

const saveSucceeds = http.patch(`/api/games/${GAME_ID}`, () =>
  HttpResponse.json({ result: {} }),
);

/** The game's details as they were created, ready to adjust. */
export const Default: Story = {
  decorators: [withGame(mockGame)],
  beforeEach({ msw }) {
    msw.use(noBridgewebs, sectionsWith(null), saveSucceeds);
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Event Name")).toHaveValue(
      "Monday AM Pairs",
    );
    await expect(canvas.getByLabelText("Director Name")).toHaveValue(
      "Jacqui Collier",
    );
    await expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled();
  },
};

/**
 * A game already mapped to a BridgeWebs event: the event shows in the picker,
 * and the director can choose another of the day's events.
 */
export const WithBridgewebsEvent: Story = {
  decorators: [withGame({ ...mockGame, bridgewebsEventId: "2" })],
  beforeEach({ msw }) {
    msw.use(bridgewebsEvents, sectionsWith(null), saveSucceeds);
  },
  play: async ({ canvas }) => {
    // The typed-name field shows until the day's events arrive.
    await waitFor(() =>
      expect(canvas.getByLabelText("Event Name")).toHaveValue("2"),
    );
  },
};

/**
 * A movement is already chosen: changing the event type or scoring would clear
 * it, so the form says so.
 */
export const MovementSelected: Story = {
  decorators: [withGame(mockGame)],
  beforeEach({ msw }) {
    msw.use(noBridgewebs, sectionsWith({ source: "MITCHELL" }), saveSucceeds);
  },
  play: async ({ canvas, userEvent }) => {
    await waitFor(() =>
      expect(canvas.queryByText(/will clear the movement/)).toBeNull(),
    );

    await userEvent.selectOptions(canvas.getByLabelText("Event Type"), "TEAMS");

    await expect(
      await canvas.findByText(/will clear the movement/),
    ).toBeInTheDocument();
  },
};

/** The save is rejected: the form shows why and Save is available again. */
export const SaveFails: Story = {
  decorators: [withGame(mockGame)],
  beforeEach({ msw }) {
    msw.use(
      noBridgewebs,
      sectionsWith(null),
      http.patch(`/api/games/${GAME_ID}`, () =>
        HttpResponse.json({ success: false, error: "No" }, { status: 500 }),
      ),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));

    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Could not save the event details",
    );
    await expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled();
  },
};
