import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { StepWeightedScore } from "./StepWeightedScore";

/**
 * The director's weighted assigned score (Law 12C1c): one or more contract
 * results, each with a percentage weight, adding up to 100%.
 */
const meta = {
  component: StepWeightedScore,
  tags: ["autodocs"],
  args: { onSubmit: fn() },
  decorators: [
    (Story) => (
      <div className="flex h-[640px] w-[360px] flex-col border">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StepWeightedScore>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Nothing entered yet: Submit waits for weights that add up to 100%. */
export const Empty: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Submit" })).toBeDisabled();
  },
};

/** Entering a component: level, suit, declarer and result, then its weight. */
export const EnteringWeight: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "+ Add Component" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "4" }));
    await userEvent.click(canvas.getByRole("button", { name: /^4\s*♠$/ }));
    await userEvent.click(canvas.getByRole("button", { name: /^4\s*♠\s*N$/ }));
    await userEvent.click(canvas.getByRole("button", { name: "=" }));
    await expect(canvas.getByLabelText("Weight percentage")).toHaveValue(100);
    await expect(canvas.getByText("Component 1 — Weight")).toBeVisible();
  },
};

/** One component so far: 60%, with 40% still to place. */
export const PartlyWeighted: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "+ Add Component" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "4" }));
    await userEvent.click(canvas.getByRole("button", { name: /^4\s*♠$/ }));
    await userEvent.click(canvas.getByRole("button", { name: /^4\s*♠\s*N$/ }));
    await userEvent.click(canvas.getByRole("button", { name: "=" }));
    const input = canvas.getByLabelText("Weight percentage");
    await userEvent.clear(input);
    await userEvent.type(input, "60");
    await userEvent.click(
      canvas.getByRole("button", { name: "Add Component" }),
    );
    await expect(canvas.getByText("(40% remaining)")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Submit" })).toBeDisabled();
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

/** A single component at 100%: Submit sends it. */
export const Complete: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "+ Add Component" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "3" }));
    await userEvent.click(canvas.getByRole("button", { name: "3NT" }));
    await userEvent.click(canvas.getByRole("button", { name: "3NTE" }));
    await userEvent.click(canvas.getByRole("button", { name: "=" }));
    await userEvent.click(
      canvas.getByRole("button", { name: "Add Component" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Submit" }));
    await expect(args.onSubmit).toHaveBeenCalledWith([
      { contract: "3NTE=", weight: 100 },
    ]);
  },
};
