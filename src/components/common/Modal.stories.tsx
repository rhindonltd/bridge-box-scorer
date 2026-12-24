import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, waitFor } from "storybook/test";
import { Modal, ModalDescription, ModalTitle } from "@/components/common/Modal";

const meta: Meta<typeof Modal> = {
  component: Modal,
  tags: ["autodocs"],
  args: { open: true, onClose: fn() },
};
export default meta;
type Story = StoryObj<typeof Modal>;

/**
 * The standard card. Escape (or a tap outside the panel) asks to close it;
 * the caller decides by setting `open`.
 */
export const Card: Story = {
  args: {
    children: (
      <>
        <ModalTitle className="mb-2 text-lg font-semibold text-gray-900">
          Call the director?
        </ModalTitle>
        <ModalDescription className="text-sm text-gray-600">
          The director will be asked to come to your table.
        </ModalDescription>
      </>
    ),
  },
  play: async ({ canvasElement, userEvent, args }) => {
    // The dialog renders in a portal, outside the story's canvas.
    const body = canvasElement.ownerDocument.body;
    await waitFor(() =>
      expect(body.querySelector('[role="dialog"]')).toBeVisible(),
    );
    await userEvent.keyboard("{Escape}");
    await expect(args.onClose).toHaveBeenCalled();
  },
};

/** A larger, scrolling panel for a long body, such as a movement preview. */
export const LargePanel: Story = {
  args: {
    panelClassName:
      "flex h-[60vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl",
    children: (
      <>
        <ModalTitle className="bg-gray-300 p-4 font-bold text-gray-800">
          Mitchell, 7 tables
        </ModalTitle>
        {/* Focusable, so the long body can be scrolled from the keyboard. */}
        <div
          tabIndex={0}
          className="flex-1 overflow-y-auto p-4 text-sm text-gray-700"
        >
          {Array.from({ length: 30 }, (_, i) => (
            <p key={i}>
              Round {i + 1}: NS pairs stay, EW pairs move up one table.
            </p>
          ))}
        </div>
      </>
    ),
  },
};
