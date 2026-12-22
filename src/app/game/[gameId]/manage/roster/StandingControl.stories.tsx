import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { StandingControl } from "./StandingControl";

const meta = {
  component: StandingControl,
  args: {
    seat: "A1NS",
    label: "Ann Smith & Bob Jones",
    status: "ACTIVE",
    onChangeStanding: fn(async () => {}),
  },
} satisfies Meta<typeof StandingControl>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Closed: a single "Change standing" button. */
export const Closed: Story = {};

/** Tapping the button opens the standing editor; Cancel closes it again. */
export const Editing: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Change standing" }),
    );
    const cancel = await canvas.findByRole("button", { name: "Cancel" });
    await userEvent.click(cancel);
    await expect(
      canvas.getByRole("button", { name: "Change standing" }),
    ).toBeVisible();
    await expect(args.onChangeStanding).not.toHaveBeenCalled();
  },
};

/** A pair already without standing opens the editor on that standing. */
export const WithoutStanding: Story = {
  args: { status: "WITHOUT_STANDING" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Change standing" }),
    );
    await expect(
      await canvas.findByRole("button", { name: "Cancel" }),
    ).toBeVisible();
  },
};
