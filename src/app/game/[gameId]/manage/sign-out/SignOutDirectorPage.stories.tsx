import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw/http";
import { delay } from "msw/utils/delay";
import { expect, fn, waitFor } from "storybook/test";
import { withGame } from "@storybook/decorators/GameDecorator";
import { mockGame } from "@/mocks/fixtures/game";
import { SignOutDirectorPage } from "./SignOutDirectorPage";

const GAME_ID = mockGame.gameId;
const signOutEndpoint = `/api/games/${GAME_ID}/director/logout`;

const meta = {
  component: SignOutDirectorPage,
  tags: ["autodocs"],
  decorators: [withGame(mockGame)],
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: { pathname: `/game/${GAME_ID}/manage/sign-out` },
    },
  },
  args: { onSignedOut: fn(), onCancel: fn() },
} satisfies Meta<typeof SignOutDirectorPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The confirmation, opened from a manage or play screen's header menu. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/admin key or a share code from another director/),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Sign Out" }),
    ).toBeEnabled();
  },
};

/** Opened from the setup menu: the setup screens have no header menu. */
export const FromSetup: Story = {
  args: { fromSetup: true },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Menu" })).toBeNull();
  },
};

/** While the sign-out request is under way, both buttons are disabled. */
export const SigningOut: Story = {
  beforeEach({ msw }) {
    localStorage.setItem(`director:${GAME_ID}`, "tok");
    msw.use(
      http.post(signOutEndpoint, async () => {
        await delay("infinite");
        return HttpResponse.json({ result: { signedOut: true } });
      }),
    );
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Sign Out" }));
    await expect(
      await canvas.findByRole("button", { name: "Signing out…" }),
    ).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await expect(args.onSignedOut).not.toHaveBeenCalled();
  },
};

/** Signing out finishes and hands back to the caller, which leaves the game. */
export const SignedOut: Story = {
  beforeEach({ msw }) {
    localStorage.setItem(`director:${GAME_ID}`, "tok");
    msw.use(
      http.post(signOutEndpoint, () =>
        HttpResponse.json({ success: true, result: { signedOut: true } }),
      ),
    );
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Sign Out" }));
    await waitFor(() => expect(args.onSignedOut).toHaveBeenCalledTimes(1));
    await expect(localStorage.getItem(`director:${GAME_ID}`)).toBeNull();
  },
};

/** Cancelling keeps the director signed in. */
export const Cancelled: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(args.onCancel).toHaveBeenCalledTimes(1);
    await expect(args.onSignedOut).not.toHaveBeenCalled();
  },
};
