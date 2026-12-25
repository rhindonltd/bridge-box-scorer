import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, waitFor } from "storybook/test";
import { SwissDrawPromptDialog } from "./SwissDrawPromptDialog";

const meta = {
  component: SwissDrawPromptDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    round: 3,
    nextRound: 4,
    onDraw: fn(),
    onCancel: fn(),
  },
} satisfies Meta<typeof SwissDrawPromptDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The dialog renders in a portal, outside the story's canvas. */
async function dialogIn(canvasElement: HTMLElement): Promise<HTMLElement> {
  const body = canvasElement.ownerDocument.body;
  let dialog: HTMLElement | null = null;
  await waitFor(() => {
    dialog = body.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog).toBeVisible();
  });
  return dialog!;
}

function button(dialog: HTMLElement, name: string): HTMLElement {
  return [...dialog.querySelectorAll<HTMLElement>("button")].find(
    (b) => b.textContent?.trim() === name,
  )!;
}

/**
 * Every result for round 3 is in: the director is asked whether to draw
 * round 4. Draw takes them to the draw screen.
 */
export const RoundComplete: Story = {
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = await dialogIn(canvasElement);
    await expect(dialog).toHaveTextContent("Round 3 is complete");
    await expect(dialog).toHaveTextContent(
      "All results for round 3 are in. Draw round 4 now?",
    );
    await userEvent.click(button(dialog, "Draw round 4"));
    await expect(args.onDraw).toHaveBeenCalled();
    await expect(args.onCancel).not.toHaveBeenCalled();
  },
};

/** Cancel leaves the director on the page they were on. */
export const Cancelled: Story = {
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = await dialogIn(canvasElement);
    await userEvent.click(button(dialog, "Cancel"));
    await expect(args.onCancel).toHaveBeenCalled();
    await expect(args.onDraw).not.toHaveBeenCalled();
  },
};

/** Escape (or a tap outside the dialog) counts as Cancel. */
export const DismissedWithEscape: Story = {
  play: async ({ canvasElement, userEvent, args }) => {
    await dialogIn(canvasElement);
    await userEvent.keyboard("{Escape}");
    await expect(args.onCancel).toHaveBeenCalled();
  },
};

/** No round is waiting to be drawn: nothing is shown. */
export const Closed: Story = {
  args: { open: false },
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.ownerDocument.body.querySelector('[role="dialog"]'),
    ).toBeNull();
  },
};
