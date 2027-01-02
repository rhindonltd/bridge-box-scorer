import { test, expect, Browser, Page } from "@playwright/test";

/**
 * Live results E2E (self-contained).
 *
 * The leaderboard display reads the standings over HTTP
 * (`GET .../leaderboard`) and asks again whenever the server announces a
 * change (`game:changed`).
 *
 * This spec uses its own game-creation helper. It verifies the leaderboard
 * display resolves past its loading spinner for a new game rather than
 * hanging or crashing.
 */

async function newContextPage(browser: Browser): Promise<Page> {
  const deviceConfig = test.info().project.use;
  const context = await browser.newContext(deviceConfig);
  return context.newPage();
}

async function createGame(page: Page, eventName: string): Promise<string> {
  await page.goto("/create/new");
  // Let the on-mount BridgeWebs fetch settle before filling; its re-render can
  // otherwise drop the first field's value in WebKit (see fixtures/game-create).
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Event Name").fill(eventName);
  await page.getByLabel("Director Name").fill("E2E Director");
  await page.getByRole("button", { name: "Create Game", exact: true }).click();

  await page.waitForURL(/\/game\/.+\/create/, { timeout: 15000 });
  const match = /\/game\/([^/]+)\/create/.exec(page.url());
  if (!match) throw new Error(`Unexpected create URL: ${page.url()}`);
  return match[1];
}

async function deleteGame(page: Page, gameId: string): Promise<void> {
  try {
    await page.goto(`/game/${gameId}/manage/delete-game`);
    await page
      .getByRole("button", { name: "Yes, Delete Game" })
      .click({ timeout: 5000 });
  } catch {
    // Best-effort cleanup.
  }
}

test.describe("Live results displays", () => {
  test("leaderboard display resolves for a new game", async ({ browser }) => {
    test.setTimeout(60_000);
    const directorPage = await newContextPage(browser);
    const displayPage = await newContextPage(browser);

    const eventName = `Live Results ${Date.now()}`;
    const gameId = await createGame(directorPage, eventName);

    try {
      await displayPage.goto(`/game/${gameId}/display/leaderboard`);
      await displayPage.waitForLoadState("networkidle");

      // The context requests its snapshot on mount and resolves past the
      // loading spinner: the full-screen standings appear, headed by the event
      // name, with their column headings.
      await expect(
        displayPage.getByRole("heading", { level: 1, name: eventName }),
      ).toBeVisible({ timeout: 15000 });
      for (const column of ["Rank", "Pair", "%"]) {
        await expect(
          displayPage.getByRole("columnheader", { name: column, exact: true }),
        ).toBeVisible();
      }
    } finally {
      await deleteGame(directorPage, gameId);
      await directorPage.context().close();
      await displayPage.context().close();
    }
  });
});
