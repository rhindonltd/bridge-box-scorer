import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { withGame } from "@storybook/decorators/GameDecorator";
import { mockGame } from "@/mocks/fixtures/game";
import type { TeamRosterEntry } from "@/db/games/queries/find-teams-roster";
import { TeamsRosterPage } from "./TeamsRosterPage";

const team = (
  section: string,
  number: string,
  name: string,
  extra: Partial<TeamRosterEntry> = {},
): TeamRosterEntry => ({
  teamId: `${section}${number}NS`,
  name,
  section,
  number,
  status: "ACTIVE",
  round: null,
  treatment: null,
  seats: [
    {
      seat: `${section}${number}NS`,
      label: "Home",
      occupants: [{ pair: `${name} home pair`, boardCount: null }],
    },
    {
      seat: `${section}${number}EW`,
      label: "Away",
      occupants: [{ pair: `${name} away pair`, boardCount: null }],
    },
  ],
  pairsUsed: 2,
  maxPairs: 4,
  ...extra,
});

const meta = {
  component: TeamsRosterPage,
  decorators: [withGame(mockGame)],
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true },
  },
  args: {
    onBack: fn(),
    onChangeStanding: fn(async () => {}),
    renderMoveDevicePanel: () => (
      <div className="rounded-lg border border-gray-300 bg-gray-100 p-4 text-center font-mono text-2xl tracking-widest">
        WXYZ
      </div>
    ),
    roster: [team("A", "1", "Smith"), team("A", "2", "Jones")],
  },
} satisfies Meta<typeof TeamsRosterPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every team active, in one section: no section pills. */
export const AllActive: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Smith")).toBeVisible();
    await expect(canvas.queryByRole("tablist")).toBeNull();
  },
};

/** No teams have sat down yet. */
export const Empty: Story = {
  args: { roster: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No teams seated yet.")).toBeVisible();
  },
};

/** Two sections: the pills filter the teams by section. */
export const MultipleSections: Story = {
  args: {
    roster: [team("A", "1", "Smith"), team("B", "1", "Brown")],
    sectionLabels: { A: "Red", B: "Blue" },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Blue" }));
    await expect(canvas.getByText("Brown")).toBeVisible();
    await expect(canvas.queryByText("Smith")).toBeNull();
  },
};

/** A withdrawn and a late team show their status and round. */
export const MixedStandings: Story = {
  args: {
    roster: [
      team("A", "1", "Smith", { status: "WITHDRAWN", round: 3 }),
      team("A", "2", "Jones", { status: "LATE", round: 2 }),
      team("A", "3", "Brown", { status: "WITHOUT_STANDING" }),
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Withdrew in round 3")).toBeVisible();
    await expect(canvas.getByText("Arrived in round 2")).toBeVisible();
    await expect(canvas.getByText("Plays but is not ranked")).toBeVisible();
  },
};

/** Opening a team offers the standing editor. */
export const TeamOpened: Story = {
  play: async ({ canvas, userEvent }) => {
    const [first] = canvas.getAllByRole("button", { expanded: false });
    await userEvent.click(first);
    await expect(
      await canvas.findByRole("button", { name: "Change standing" }),
    ).toBeVisible();
  },
};
