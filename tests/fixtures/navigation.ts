import type { Page } from "@playwright/test";
/**
 * Navigate to `url`, tolerating a competing client-side navigation. Right after
 * create/start/select the app may still be settling its own redirect (e.g.
 * landing on `/manage`), which interrupts a plain `goto` ("interrupted by
 * another navigation"). Waiting only until "commit" (not "load") and trying
 * again 0.4 s later (up to three attempts) rides out that race. Callers assert
 * on real content afterwards, so we do not need to wait for full load here.
 */
export async function gotoStable(page: Page, url: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.goto(url, { waitUntil: "commit" });
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (
        attempt === 2 ||
        !message.includes("interrupted by another navigation")
      ) {
        throw err;
      }
      // Another navigation (e.g. a redirect) won the race: let it land, then
      // try again.
      await page.waitForLoadState("domcontentloaded").catch(() => {});
    }
  }
}
