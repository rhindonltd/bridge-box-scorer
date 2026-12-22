import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { RosterSectionPills } from "./RosterSectionPills";

const meta = {
  component: RosterSectionPills,
  args: {
    sections: ["A", "B"],
    selected: "ALL",
    onSelect: fn(),
  },
} satisfies Meta<typeof RosterSectionPills>;

export default meta;
type Story = StoryObj<typeof meta>;

/** All sections shown: the All pill is selected. */
export const AllSelected: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole("tab", { name: "All" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.click(canvas.getByRole("tab", { name: "B" }));
    await expect(args.onSelect).toHaveBeenCalledWith("B");
  },
};

/** One section picked. */
export const SectionSelected: Story = {
  args: { selected: "B" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("tab", { name: "B" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
};

/** Sections with display names show the name; one without shows its letter. */
export const NamedSections: Story = {
  args: {
    sections: ["A", "B", "C"],
    labels: { A: "Red", B: "Blue" },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("tab", { name: "Red" })).toBeVisible();
    await expect(canvas.getByRole("tab", { name: "C" })).toBeVisible();
  },
};
