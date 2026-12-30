import { test, expect, type Browser, type Page } from "@playwright/test";
import { unlockSettings } from "../fixtures/settings";
import { newParticipant } from "./support";

/**
 * The EBU settings screen (Settings -> EBU) saving through the real server:
 * the details are stored, the password is never shown back, and the same save
 * sets the club details the results files use.
 *
 * The rest is checked without a browser: the form's validation and states in
 * EbuSettingsPage.test.tsx and the stories; the API in
 * src/app/api/system/ebu/route.test.ts; that an upload sends exactly the saved
 * login (including a number changed alone keeping the password) in
 * src/app/api/games/[gameId]/ebu/upload/route.test.ts; the Settings gate in
 * admin-key.journey.ts.
 */
async function settingsPage(
  browser: Browser,
  request: import("@playwright/test").APIRequestContext,
): Promise<Page> {
  const page = await newParticipant(browser);
  await unlockSettings(page, request);
  return page;
}

/**
 * Fill the form and press Save. The club name is always required, so it is
 * filled too. A blank password is left untouched.
 */
async function save(page: Page, number: string, password: string) {
  await page.getByLabel("Club Name").fill("E2E Bridge Club");
  await page.getByLabel("EBU Club Number").fill(number);
  if (password) await page.getByLabel("EBU Password").fill(password);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

test.describe("EBU settings", () => {
  test("saving stores the details; the password is never shown back", async ({
    browser,
    request,
  }) => {
    const page = await settingsPage(browser, request);
    try {
      await page.goto("/settings/ebu");
      await save(page, "  123456  ", "first-password");
      await expect(page.getByText("✅ EBU settings saved")).toBeVisible({
        timeout: 15000,
      });
      // Configured now: the password box empties and says one is kept.
      await expect(page.getByLabel("EBU Password")).toHaveValue("");
      await expect(page.getByText(/A password is saved/)).toBeVisible();

      // Reopening shows the number (trimmed) and a keep-it placeholder.
      await page.reload();
      await expect(page.getByLabel("EBU Club Number")).toHaveValue("123456", {
        timeout: 15000,
      });
      await expect(page.getByLabel("EBU Password")).toHaveAttribute(
        "placeholder",
        /leave blank to keep/,
      );

      // The server reports only that a password exists, never what it is.
      const status = await (await request.get("/api/system/ebu")).json();
      expect(status.result).toEqual({ configured: true, ebuNumber: "123456" });
      expect(JSON.stringify(status)).not.toContain("first-password");

      // The same save set the club details the results files use.
      const club = await (await request.get("/api/system/club")).json();
      expect(club.result.club).toMatchObject({
        name: "E2E Bridge Club",
        clubNumber: "123456",
      });
    } finally {
      await page.context().close();
    }
  });
});
