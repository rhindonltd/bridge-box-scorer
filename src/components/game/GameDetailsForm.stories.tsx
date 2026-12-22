import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw/http";
import { expect, fn, waitFor, within } from "storybook/test";
import { SWRConfig } from "swr";
import { GameDetailsForm } from "./GameDetailsForm";
import {
  type GameDetailsInitial,
  useGameDetailsForm,
} from "./use-game-details-form";

const BRIDGEWEBS_EVENTS = "/api/games/bridgewebs/events";

// The form is driven by its hook, so each story renders the pair together with
// a submit button standing in for the page's action bar.
function GameDetailsFormDemo({
  initial,
  error,
  onSave,
}: {
  initial?: GameDetailsInitial;
  error?: string;
  onSave: (details: unknown) => void;
}) {
  const form = useGameDetailsForm(initial);
  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <GameDetailsForm
          form={form}
          formId="details-form"
          onSubmit={() => {
            if (form.validate()) onSave(form.details);
          }}
          error={error}
        />
      </div>
      <div className="p-2">
        <button
          type="submit"
          form="details-form"
          className="w-full rounded-xl bg-blue-600 py-3.5 text-lg font-semibold text-white"
        >
          Save
        </button>
      </div>
    </div>
  );
}

const meta = {
  component: GameDetailsFormDemo,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: { onSave: fn() },
  // Stories share one page, and with it SWR's cache: give each its own, so a
  // story's BridgeWebs events come from its own handler.
  decorators: [
    (Story) => (
      <SWRConfig value={{ provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
} satisfies Meta<typeof GameDetailsFormDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

const noBridgewebs = http.get(BRIDGEWEBS_EVENTS, () =>
  HttpResponse.json({ result: { configured: false, events: [] } }),
);

const withEvents = http.get(BRIDGEWEBS_EVENTS, ({ request }) => {
  const date = new URL(request.url).searchParams.get("date");
  return HttpResponse.json({
    result: {
      configured: true,
      events:
        date === "2099-01-05"
          ? [{ id: "7", title: "Monday Evening Pairs" }]
          : [
              { id: "1", title: "Monday Duplicate" },
              { id: "2", title: "Afternoon Teams" },
            ],
    },
  });
});

/**
 * A new game: today's date, a typed event name and the standard options. No
 * BridgeWebs, so there is no event picker.
 */
export const NewGame: Story = {
  beforeEach({ msw }) {
    msw.use(noBridgewebs);
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Event Name").tagName).toBe("INPUT");
    await expect(canvas.getByLabelText("Event Type")).toHaveValue("PAIRS");
    await expect(canvas.getByLabelText("Scoring")).toHaveValue("MP");
    await expect(canvas.queryByText("Use BridgeWebs Event")).toBeNull();
  },
};

/** A game that already exists: every field starts from the saved values. */
export const Prefilled: Story = {
  beforeEach({ msw }) {
    msw.use(noBridgewebs);
  },
  args: {
    initial: {
      eventDate: "2099-01-05",
      eventName: "Friday Teams",
      director: "Jacqui Collier",
      eventType: "TEAMS",
      teamsScoring: "IMP_VP",
      leadCardRequired: false,
      handEntryEnabled: true,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Event Date")).toHaveValue("2099-01-05");
    await expect(canvas.getByLabelText("Event Name")).toHaveValue(
      "Friday Teams",
    );
    await expect(canvas.getByLabelText("Director Name")).toHaveValue(
      "Jacqui Collier",
    );
    await expect(canvas.getByLabelText("Scoring")).toHaveValue("IMP_VP");
  },
};

/** Swiss Teams is always IMP Victory Points, so Scoring is shown, not chosen. */
export const SwissTeams: Story = {
  beforeEach({ msw }) {
    msw.use(noBridgewebs);
  },
  args: {
    initial: {
      eventName: "Swiss Teams",
      director: "Jacqui Collier",
      eventType: "SWISS_TEAMS",
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("IMP (Victory Points)")).toBeInTheDocument();
    await expect(canvas.queryByLabelText("Scoring")).toBeNull();
  },
};

/**
 * BridgeWebs has events for the day: a switch offers them in place of a typed
 * event name, and picking one copies its title into the name.
 */
export const WithBridgewebsEvents: Story = {
  beforeEach({ msw }) {
    msw.use(withEvents);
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
      "Afternoon Teams",
    );
    await expect(canvas.getByLabelText("Event Name")).toHaveValue("2");
  },
};

/**
 * Changing the date offers that day's BridgeWebs events, and drops the event
 * chosen for the old day.
 */
export const ChangingTheDate: Story = {
  beforeEach({ msw }) {
    msw.use(withEvents);
  },
  args: { initial: { bridgewebsEventId: "2", eventName: "Afternoon Teams" } },
  play: async ({ canvas, userEvent }) => {
    // The typed-name field shows until the day's events arrive.
    await waitFor(() =>
      expect(canvas.getByLabelText("Event Name")).toHaveValue("2"),
    );

    // A native date input can't be typed into reliably, so set its value.
    const date = canvas.getByLabelText("Event Date") as HTMLInputElement;
    await userEvent.clear(date);
    await userEvent.type(date, "2099-01-05");

    await expect(
      await canvas.findByRole("option", { name: "Monday Evening Pairs" }),
    ).toBeInTheDocument();
    await expect(canvas.getByLabelText("Event Name")).toHaveValue("");
  },
};

/** Saving with the date, event name and director missing highlights each. */
export const MissingDetails: Story = {
  beforeEach({ msw }) {
    msw.use(noBridgewebs);
  },
  args: { initial: { eventDate: "" } },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));

    for (const label of ["Event Date", "Event Name", "Director Name"]) {
      await expect(canvas.getByLabelText(label)).toHaveAttribute(
        "aria-invalid",
        "true",
      );
    }
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

/** The page's save failed: the reason shows at the bottom of the form. */
export const SaveFailed: Story = {
  beforeEach({ msw }) {
    msw.use(noBridgewebs);
  },
  args: { error: "Could not save the event details. Please try again." },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Could not save the event details",
    );
  },
};
