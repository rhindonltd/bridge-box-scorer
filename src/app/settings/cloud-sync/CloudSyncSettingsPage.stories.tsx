import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { http, HttpResponse } from "msw/http";
import { delay } from "msw/utils/delay";
import { SWRConfig } from "swr";
import { CloudSyncSettingsPage } from "@/app/settings/cloud-sync/CloudSyncSettingsPage";
import type { CloudSyncStatus } from "@/lib/system/cloud-sync";
import { swrKeys } from "@/swr/swr-keys";

const NEVER = { last_success: null, last_attempt: null, last_result: null };
const threeMinutesAgo = () => new Date(Date.now() - 3 * 60_000).toISOString();

function backedUp(): CloudSyncStatus {
  return {
    enabled: true,
    backup: {
      last_success: threeMinutesAgo(),
      last_attempt: threeMinutesAgo(),
      last_result: "ok",
    },
    logs: NEVER,
  };
}

function statusHandler(status: CloudSyncStatus) {
  return http.get(swrKeys.cloudSyncStatus(), () =>
    HttpResponse.json({ success: true, result: status }),
  );
}

const meta: Meta<typeof CloudSyncSettingsPage> = {
  component: CloudSyncSettingsPage,
  decorators: [
    // A fresh SWR cache per story, so one story's data never shows in the next.
    (Story) => (
      <SWRConfig value={{ provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: { pathname: "/settings/cloud-sync" },
    },
  },
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof CloudSyncSettingsPage>;

/** Cloud backup is on and the box backed up a few minutes ago. */
export const BackedUp: Story = {
  beforeEach({ msw }) {
    msw.use(statusHandler(backedUp()));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "Back up now" }),
    ).toBeEnabled();
  },
};

/** Pressing "Back up now" starts a backup and holds the button off briefly. */
export const BackupStarted: Story = {
  beforeEach({ msw }) {
    msw.use(
      statusHandler(backedUp()),
      http.post(swrKeys.cloudSync(), () =>
        HttpResponse.json({ success: true, result: null }),
      ),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Back up now" }),
    );
    await expect(await canvas.findByText(/Backup started/)).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Backing up..." }),
    ).toBeDisabled();
  },
};

/** The box refused the backup; its reason is shown. */
export const BackupRefused: Story = {
  beforeEach({ msw }) {
    msw.use(
      statusHandler(backedUp()),
      http.post(swrKeys.cloudSync(), () =>
        HttpResponse.json(
          { success: false, error: "Cloud backup isn't set up on this box" },
          { status: 409 },
        ),
      ),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Back up now" }),
    );
    await expect(
      await canvas.findByText("Cloud backup isn't set up on this box"),
    ).toBeVisible();
  },
};

/** Cloud backup is not part of this box's subscription. */
export const NotEnabled: Story = {
  beforeEach({ msw }) {
    msw.use(statusHandler({ enabled: false, backup: NEVER, logs: NEVER }));
  },
};

/** Waiting for the first status read. */
export const Loading: Story = {
  beforeEach({ msw }) {
    msw.use(
      http.get(swrKeys.cloudSyncStatus(), async () => {
        await delay("infinite");
        return HttpResponse.json({ success: true, result: backedUp() });
      }),
    );
  },
};
