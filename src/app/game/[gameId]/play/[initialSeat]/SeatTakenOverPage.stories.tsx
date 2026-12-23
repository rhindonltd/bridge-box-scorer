import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import { SeatTakenOverPage } from "@/app/game/[gameId]/play/[initialSeat]/SeatTakenOverPage";
import { withGame } from "@storybook/decorators/GameDecorator";
import { mockGame } from "@/mocks/fixtures/game";

const meta: Meta<typeof SeatTakenOverPage> = {
  component: SeatTakenOverPage,
  decorators: [withGame(mockGame)],
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: { pathname: `/game/${mockGame.gameId}/play/A1NS` },
    },
  },
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof SeatTakenOverPage>;

/**
 * Another device claimed this seat's change-device code, so this device was
 * signed out of the seat. There is no way back to the seat: the only action
 * returns to the main menu.
 */
export const SeatMoved: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(
      canvas.getByRole("heading", {
        name: "This seat has moved to another device",
      }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Back to main menu" }),
    );
    await expect(getRouter().replace).toHaveBeenCalledWith("/");
  },
};
