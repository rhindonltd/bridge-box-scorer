import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { NetworkPicker } from "./NetworkPicker";

const networks = [
  { ssid: "Home WiFi", signal: 90 },
  { ssid: "CoffeeShop", signal: 60 },
  { ssid: "Neighbor", signal: 30 },
];

const meta = {
  component: NetworkPicker,
  args: { networks, selected: null, onSelect: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-sm p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NetworkPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing chosen yet: opening the list and tapping a network chooses it. */
export const NothingSelected: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "-- Select WiFi --" }),
    );
    await userEvent.click(await canvas.findByText("CoffeeShop"));
    await expect(args.onSelect).toHaveBeenCalledWith("CoffeeShop");
  },
};

/** A chosen network shows in the button with its signal strength. */
export const NetworkSelected: Story = {
  args: { selected: networks[0] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button")).toHaveTextContent("Home WiFi");
  },
};

/** The scan found nothing: the list opens empty. */
export const NoNetworks: Story = {
  args: { networks: [] },
};
