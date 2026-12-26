import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { DrawCard, DrawChip } from "./SwissDrawReview";

/**
 * The building blocks of the Swiss draw reviews: a card for one table or
 * match, holding two tappable chips. See the SwissDrawPreview and
 * SwissTeamsDrawPreview stories for them in a whole draw.
 */
const meta = {
  component: DrawChip,
  tags: ["autodocs"],
  args: {
    heading: "N/S",
    total: "12.50",
    selected: false,
    onClick: fn(),
    children: (
      <>
        <div className="text-sm text-gray-800">Ann Archer</div>
        <div className="text-sm text-gray-800">Bob Baker</div>
      </>
    ),
  },
  decorators: [
    (Story) => (
      <div className="w-64 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DrawChip>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A pair ready to be picked. Tapping it reports the tap. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const chip = canvas.getByRole("button", { pressed: false });
    await userEvent.click(chip);
    await expect(args.onClick).toHaveBeenCalled();
  },
};

/** The first pick of a swap: outlined in blue and pressed. */
export const Selected: Story = {
  args: { selected: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { pressed: true })).toBeVisible();
  },
};

/** A stationary pair: amber, and it can't be picked. */
export const Locked: Story = {
  args: { locked: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button")).toBeDisabled();
  },
};

/** No leaderboard line yet, so no total in the band. */
export const NoTotal: Story = {
  args: { total: null },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/VP$/)).not.toBeInTheDocument();
  },
};

/** A table the director should check: amber outline and a badge saying why. */
export const CardNeedingCheck: Story = {
  render: (args) => (
    <DrawCard testId="table-card-1" title="Table 1" problem="Check this table">
      <DrawChip {...args} />
      <DrawChip {...args} heading="E/W" />
    </DrawCard>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Check this table")).toBeVisible();
  },
};

/** A table with nothing to check. */
export const Card: Story = {
  render: (args) => (
    <DrawCard testId="table-card-2" title="Table 2" problem={null}>
      <DrawChip {...args} />
      <DrawChip {...args} heading="E/W" />
    </DrawCard>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("button")).toHaveLength(2);
  },
};
