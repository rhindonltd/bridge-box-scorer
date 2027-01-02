import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { delay, http, HttpResponse } from "msw";
import { expect, fn, waitFor } from "storybook/test";
import { SWRConfig } from "swr";
import { TeamsMovementPicker } from "./TeamsMovementPicker";
import type { TeamsCatalogMovementSummary } from "@/modules/movement-catalog";
import { swrKeys } from "@/swr/swr-keys";

const GAME_ID = "game-1";
const SECTION = "A";

/** The teams library answering with `movements` for `tables` teams. */
const library = (tables: number, movements: TeamsCatalogMovementSummary[]) =>
  http.get(swrKeys.teamsMovements(tables), () =>
    HttpResponse.json({ success: true, result: movements }),
  );

/** One stored movement in the teams library, for four teams. */
const FOUR_TEAM_LIBRARY: TeamsCatalogMovementSummary[] = [
  {
    id: 12,
    name: "Four-team Swiss pattern",
    tables: 4,
    boards: 24,
    boardsPerRound: 8,
    rounds: 3,
  },
];

const meta = {
  component: TeamsMovementPicker,
  tags: ["autodocs"],
  args: {
    gameId: GAME_ID,
    section: SECTION,
    tables: 4,
    selectedMovement: null,
    onSelected: fn(),
  },
  decorators: [
    // Stories share one page, and with it SWR's cache: give each its own.
    (Story) => (
      <SWRConfig value={{ provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
} satisfies Meta<typeof TeamsMovementPicker>;
export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Four teams: Circulation and Stagger at several boards per round, plus the
 * library's movement, grouped by how many boards each team plays.
 */
export const FourTeams: Story = {
  beforeEach({ msw }) {
    msw.use(library(4, FOUR_TEAM_LIBRARY));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "12 boards" }),
    ).toBeVisible();
    await expect(
      canvas.getAllByRole("heading", { name: "Circulation" }).length,
    ).toBeGreaterThan(0);
    await expect(
      canvas.getAllByRole("heading", { name: "Stagger" }).length,
    ).toBeGreaterThan(0);
    await expect(
      canvas.getByRole("heading", { name: "Four-team Swiss pattern" }),
    ).toBeVisible();
  },
};

/** Two teams: only Head to Head matches are offered. */
export const TwoTeams: Story = {
  args: { tables: 2 },
  beforeEach({ msw }) {
    msw.use(library(2, []));
  },
  play: async ({ canvas }) => {
    const cards = await canvas.findAllByTestId("teams-movement-card");
    await expect(cards).toHaveLength(4);
    for (const card of cards) {
      await expect(card).toHaveTextContent("Head to Head");
    }
  },
};

/**
 * Five teams with All Play All at 4 boards a round already chosen: that card
 * is marked Selected and pressed.
 */
export const MovementSelected: Story = {
  args: {
    tables: 5,
    selectedMovement: {
      source: "AMERICAN_WHIST_TEAMS",
      americanWhistTeams: { teams: 5, boardsPerRound: 4 },
    },
  },
  beforeEach({ msw }) {
    msw.use(library(5, []));
  },
  play: async ({ canvas }) => {
    await canvas.findAllByTestId("teams-movement-card");
    const pressed = canvas.getAllByRole("button", { pressed: true });
    await expect(pressed).toHaveLength(1);
    await expect(pressed[0]).toHaveTextContent("Selected");
    await expect(
      canvas.getByRole("heading", { name: "16 boards" }),
    ).toBeVisible();
  },
};

/** A team count with no movement at all says so. */
export const NoMovements: Story = {
  args: { tables: 1 },
  beforeEach({ msw }) {
    msw.use(library(1, []));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("No teams movements are available for 1 tables."),
    ).toBeVisible();
    await expect(canvas.queryByTestId("teams-movement-card")).toBeNull();
  },
};

/** While the library loads, nothing is listed yet. */
export const Loading: Story = {
  beforeEach({ msw }) {
    msw.use(
      http.get(swrKeys.teamsMovements(4), async () => {
        await delay("infinite");
        return HttpResponse.json({ success: true, result: [] });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByTestId("teams-movement-card")).toBeNull();
    await expect(canvas.queryByText(/No teams movements/)).toBeNull();
  },
};

/**
 * Choosing a card opens its preview; Select saves it for the section
 * and tells the caller.
 */
export const SelectMovement: Story = {
  args: { tables: 2 },
  beforeEach({ msw }) {
    msw.use(
      library(2, []),
      http.put(`/api/games/${GAME_ID}/sections/${SECTION}/movement`, () =>
        HttpResponse.json({ success: true, result: null }),
      ),
    );
  },
  play: async ({ canvas, canvasElement, userEvent, args }) => {
    const [first] = await canvas.findAllByTestId("teams-movement-card");
    await userEvent.click(first);
    // The preview dialog renders in a portal, outside the story's canvas.
    const body = canvasElement.ownerDocument.body;
    const selectButton = await waitFor(() => {
      const button = [
        ...body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
      ].find((b) => b.textContent === "Select");
      expect(button).toBeDefined();
      return button!;
    });
    await userEvent.click(selectButton);
    await waitFor(() => expect(args.onSelected).toHaveBeenCalled());
  },
};
