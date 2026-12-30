import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { HalfMatchCard } from "./HalfMatchCard";

const names: Record<number, [string, string]> = {
  1: ["Ann One", "Bob Two"],
  4: ["Cat Three", "Dan Four"],
  6: ["Eve Five", "Fay Six"],
};

const meta = {
  component: HalfMatchCard,
  args: {
    anchorTable: 3,
    group: { anchor: 1, halfOneOpponent: 4, halfTwoOpponent: 6 },
    nameLines: (id) => names[id] ?? [`Pair ${id}`, ""],
  },
} satisfies Meta<typeof HalfMatchCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three named pairs: the sentence uses their first names. */
export const NamedPairs: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        "Ann & Bob plays the whole round at table 3: Cat & Dan in the first half, then Eve & Fay swaps in for the second half.",
      ),
    ).toBeVisible();
  },
};

/** Pairs with no resolved names fall back to their pair numbers. */
export const UnnamedPairs: Story = {
  args: { nameLines: (id) => [`Pair ${id}`, ""] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/Pair 1 plays the whole round/),
    ).toBeVisible();
  },
};
