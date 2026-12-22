import { test, expect } from "@playwright/test";
import {
  closeDevices,
  directorStorage,
  newDevice,
  seedGame,
} from "../fixtures/seeded-game";

/**
 * A director signs out of a game on one device.
 *
 * The sign-out screen asks first. Signing out ends that device's session on the
 * server (so the old token no longer works) and sends it home, while a
 * co-director on another device stays signed in. Cancelling changes nothing.
 */
test.describe("Director sign out", () => {
  test("signing out ends this device's access only", async ({
    browser,
    request,
  }) => {
    test.setTimeout(60_000);
    const eventName = `Sign Out ${Date.now()}`;
    const game = await seedGame({ scoring: "MP", tables: 3, eventName });
    const leaving = await (
      await newDevice(browser, directorStorage(game))
    ).newPage();
    try {
      await leaving.goto(`/game/${game.gameId}/manage`);
      await expect(
        leaving.getByRole("button", { name: "Delete Game" }),
      ).toBeVisible({ timeout: 15000 });

      // A co-director, signed in with a share code before this device leaves.
      const share = await request.post(`/api/games/${game.gameId}/share-code`, {
        headers: { "x-director-token": game.directorToken },
      });
      const { code } = (await share.json()).result;
      const claim = await request.post("/api/director-codes/claim", {
        data: { code, gameId: game.gameId },
      });
      const coDirector = (await claim.json()).result.directorToken as string;

      // Cancelling keeps the director on the game.
      await leaving.getByRole("button", { name: "Menu" }).click();
      await leaving
        .getByRole("menuitem", { name: "Sign Out of This Game" })
        .click();
      await expect(
        leaving.getByText(/admin key or a share code from another director/),
      ).toBeVisible();
      await leaving.getByRole("button", { name: "Cancel" }).click();
      await expect(
        leaving.getByRole("button", { name: "Delete Game" }),
      ).toBeVisible({ timeout: 15000 });

      // Signing out goes home and forgets the token here.
      await leaving.getByRole("button", { name: "Menu" }).click();
      await leaving
        .getByRole("menuitem", { name: "Sign Out of This Game" })
        .click();
      await leaving.getByRole("button", { name: "Sign Out" }).click();
      await expect(leaving).toHaveURL((url) => url.pathname === "/", {
        timeout: 15000,
      });
      expect(
        await leaving.evaluate(
          (id) => localStorage.getItem(`director:${id}`),
          game.gameId,
        ),
      ).toBeNull();

      // The old token no longer works anywhere; the co-director's still does.
      const validate = (token: string) =>
        request.get(`/api/games/${game.gameId}/director/validate`, {
          headers: { "x-director-token": token },
        });
      expect((await validate(game.directorToken)).status()).toBe(401);
      expect((await validate(coDirector)).status()).toBe(200);

      // The manage screens now send this device away.
      await leaving.goto(`/game/${game.gameId}/manage`);
      await expect(leaving).toHaveURL((url) => url.pathname === "/manage", {
        timeout: 15000,
      });
    } finally {
      await closeDevices(leaving);
    }
  });
});
