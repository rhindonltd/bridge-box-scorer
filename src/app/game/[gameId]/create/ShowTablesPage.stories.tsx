import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw/http";
import { expect } from "storybook/test";
import { SWRConfig } from "swr";
import { ShowTablesPage } from "@/app/game/[gameId]/create/ShowTablesPage";
import { withGame } from "@storybook/decorators/GameDecorator";
import { pairsGame4Tables } from "@/mocks/fixtures/game";
import { swrKeys } from "@/swr/swr-keys";
import type { Pair, PairSeat } from "@/model/participants";

const GAME_ID = pairsGame4Tables.gameId;

const section = (letter: string, tables: number, ordinal: number) => ({
  section: letter,
  label: letter,
  tables,
  ordinal,
  selectedMovement: null,
});

const pair = (seat: PairSeat, id: number, surname: string): Pair => ({
  type: "PAIR",
  initialSeat: seat,
  player1: { id, firstName: "Ann", lastName: surname, nationalId: null },
  player2: {
    id: id + 1,
    firstName: "Bob",
    lastName: surname,
    nationalId: null,
  },
});

/** The page's reads: seated pairs, sections, expected-late seats. */
function setupHandlers({
  pairs = [] as Pair[],
  sections = [section("A", 4, 0)],
  expectedLate = [] as string[],
}) {
  return [
    http.get(swrKeys.pairs(GAME_ID), () =>
      HttpResponse.json({ success: true, result: { pairs } }),
    ),
    http.get(swrKeys.sections(GAME_ID), () =>
      HttpResponse.json({ success: true, result: { sections } }),
    ),
    http.get(swrKeys.expectedLateSeats(GAME_ID), () =>
      HttpResponse.json({ success: true, result: { seats: expectedLate } }),
    ),
    // Resizing a section fires PUT /sections/:section/tables. Mock it so
    // changing the table count succeeds instead of erroring against a
    // backend that isn't there.
    http.put(`${swrKeys.sections(GAME_ID)}/:section/tables`, () =>
      HttpResponse.json({ success: true, result: { ok: true } }),
    ),
  ];
}

const meta: Meta<typeof ShowTablesPage> = {
  title: "App/Create/Game/ShowTablesPage",
  component: ShowTablesPage,
  decorators: [
    withGame(pairsGame4Tables),
    // A fresh SWR cache per story, so one story's data never leaks into the next.
    (Story) => (
      <SWRConfig value={{ provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
    },
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ShowTablesPage>;

/** A new game: four empty tables in one section, no movement chosen yet. */
export const Default: Story = {
  beforeEach({ msw }) {
    msw.use(...setupHandlers({}));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "Manage table 4" }),
    ).toBeVisible();
    await expect(
      canvas.queryByText("Combined ranking across sections"),
    ).toBeNull();
  },
};

/** Pairs have taken their seats at two of the tables. */
export const PairsSeated: Story = {
  beforeEach({ msw }) {
    msw.use(
      ...setupHandlers({
        pairs: [
          pair("A1NS", 1, "Smith"),
          pair("A1EW", 3, "Jones"),
          pair("A2NS", 5, "Brown"),
        ],
      }),
    );
  },
  play: async ({ canvas }) => {
    // Each pair's two players share a surname, so each shows twice.
    await expect(await canvas.findAllByText("Smith")).toHaveLength(2);
    await expect(canvas.getAllByText("Brown")).toHaveLength(2);
  },
};

/**
 * Two sections: section pills, and the choice of one ranking across the
 * sections or one per section.
 */
export const MultipleSections: Story = {
  beforeEach({ msw }) {
    msw.use(
      ...setupHandlers({ sections: [section("A", 3, 0), section("B", 2, 1)] }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Combined ranking across sections"),
    ).toBeVisible();
  },
};
