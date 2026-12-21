import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw/http";
import { expect, fireEvent, userEvent, within } from "storybook/test";
import { SWRConfig } from "swr";
import { CreateGamePage } from "@/app/create/CreateGamePage";

// The BridgeWebs events endpoint takes a ?date= query; match on path so the
// handler applies regardless of the (today's-date) query string.
const BRIDGEWEBS_EVENTS = "/api/games/bridgewebs/events";

const meta: Meta<typeof CreateGamePage> = {
  title: "App/Create/CreateGamePage",
  component: CreateGamePage,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/create/new",
      },
    },
  },
  tags: ["autodocs"],
};

export default meta;

type Story = StoryObj<typeof CreateGamePage>;

/**
 * BridgeWebs not configured (or unreachable): the form degrades gracefully to
 * a plain free-text Event Name with no BridgeWebs switch — the default
 * create-game experience.
 */
export const NoBridgewebs: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(BRIDGEWEBS_EVENTS, () =>
          HttpResponse.json({ result: { configured: false, events: [] } }),
        ),
      ],
    },
  },
};

/**
 * BridgeWebs configured with events for the day: a "Use BridgeWebs Event"
 * switch appears above the Event Name field. Turning it on swaps the Event Name
 * text field for a dropdown of the day's BridgeWebs events.
 */
export const WithBridgewebsEvents: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(BRIDGEWEBS_EVENTS, () =>
          HttpResponse.json({
            result: {
              configured: true,
              events: [
                { id: "1", title: "Monday Duplicate" },
                { id: "2", title: "Afternoon Teams" },
              ],
            },
          }),
        ),
      ],
    },
  },
};

// A fixed day far enough ahead to always be selectable.
const LATER_DATE = "2099-01-05";

/**
 * A director preparing ahead picks a later Event Date: the BridgeWebs events
 * offered switch to that day's events, and an event chosen for the old day is
 * dropped.
 */
export const LaterDate: Story = {
  // Stories share one page, and with it SWR's cache: give this story its own,
  // so today's events come from this story's handler rather than from an
  // earlier story's cached response.
  decorators: [
    (Story) => (
      <SWRConfig value={{ provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
  parameters: {
    msw: {
      handlers: [
        http.get(BRIDGEWEBS_EVENTS, ({ request }) => {
          const date = new URL(request.url).searchParams.get("date");
          return HttpResponse.json({
            result: {
              configured: true,
              events:
                date === LATER_DATE
                  ? [{ id: "7", title: "Monday Evening Pairs" }]
                  : [{ id: "1", title: "Monday Duplicate" }],
            },
          });
        }),
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    const bridgewebsSwitch = await canvas.findByRole("group", {
      name: "Use BridgeWebs Event",
    });
    await userEvent.click(
      within(bridgewebsSwitch).getByRole("button", { name: "Yes" }),
    );
    await userEvent.selectOptions(
      canvas.getByLabelText("Event Name"),
      "Monday Duplicate",
    );

    // A native date input can't be typed into reliably, so set its value.
    fireEvent.change(canvas.getByLabelText("Event Date"), {
      target: { value: LATER_DATE },
    });

    await expect(
      await canvas.findByRole("option", { name: "Monday Evening Pairs" }),
    ).toBeInTheDocument();
    await expect(
      canvas.queryByRole("option", { name: "Monday Duplicate" }),
    ).toBeNull();
    await expect(canvas.getByLabelText("Event Name")).toHaveValue("");
  },
};

/**
 * Tapping Create Game with the Event Date cleared highlights the date and
 * creates nothing.
 */
export const InvalidDate: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(BRIDGEWEBS_EVENTS, () =>
          HttpResponse.json({ result: { configured: false, events: [] } }),
        ),
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    fireEvent.change(await canvas.findByLabelText("Event Date"), {
      target: { value: "" },
    });
    await userEvent.click(canvas.getByRole("button", { name: "Create Game" }));
    await expect(canvas.getByLabelText("Event Date")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  },
};

/** Configured but no events for the chosen date: picker stays hidden. */
export const ConfiguredNoEvents: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(BRIDGEWEBS_EVENTS, () =>
          HttpResponse.json({ result: { configured: true, events: [] } }),
        ),
      ],
    },
  },
};

/**
 * Tapping Create Game with the event name and director blank highlights both
 * fields and creates nothing.
 */
export const MissingDetails: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(BRIDGEWEBS_EVENTS, () =>
          HttpResponse.json({ result: { configured: false, events: [] } }),
        ),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Create Game" }),
    );
    await expect(canvas.getByLabelText("Event Name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  },
};
