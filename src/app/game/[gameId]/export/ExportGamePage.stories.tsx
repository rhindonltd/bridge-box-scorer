import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { ExportGamePage } from "@/app/game/[gameId]/export/ExportGamePage";
import { withGame } from "@storybook/decorators/GameDecorator";
import { mockGame } from "@/mocks/fixtures/game";

const meta: Meta<typeof ExportGamePage> = {
  title: "App/Export/ExportGamePage",
  component: ExportGamePage,
  decorators: [
    withGame({ ...mockGame, finalisedAt: new Date().toISOString() }),
  ],
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: { pathname: `/game/${mockGame.gameId}/export` },
    },
  },
  args: {
    onDownloadPbnClick: fn(),
    showClubWarning: false,
  },
};
export default meta;

type Story = StoryObj<typeof ExportGamePage>;

/**
 * What a player sees: only the PBN download. The USEBIO file carries players'
 * EBU numbers, so it is offered to the director only.
 */
export const Player: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Download PBN" }),
    ).toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: "Download USEBIO" }),
    ).not.toBeInTheDocument();
  },
};

/** A director's device: the USEBIO download is offered too. */
export const Director: Story = {
  args: { onDownloadUsebioClick: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Download USEBIO" }),
    );
    await expect(args.onDownloadUsebioClick).toHaveBeenCalled();
    await expect(args.onDownloadPbnClick).not.toHaveBeenCalled();
  },
};

/** A director whose club details are not set yet. */
export const DirectorClubMissing: Story = {
  args: { onDownloadUsebioClick: fn(), showClubWarning: true },
};
